import { db } from "../db";
import { fetchChannelPage, type TgPage, type TgPost } from "../telegram";

// Новини з Telegram-каналів: канали, збережені пости, позначки «прочитано».

export type NewsReader = "owner" | "share";

export type NewsChannel = {
  id: string;
  username: string;
  title: string | null;
  description: string | null;
  avatar_url: string | null;
  last_fetched_at: Date | null;
  last_error: string | null;
};

export type NewsChannelRow = NewsChannel & {
  unread: number;
  last_date: Date | null;
  last_text: string | null;
  last_has_photo: boolean;
};

export type NewsPost = {
  post_id: number;
  date: Date | null;
  html: string;
  photos: string[];
  video: TgPost["video"];
  poll: string | null;
  forwarded_from: string | null;
  link_preview: TgPost["linkPreview"];
  views: string | null;
};

/** Канали з кількістю непрочитаних і останнім постом — для списку. */
export async function listChannels(reader: NewsReader): Promise<NewsChannelRow[]> {
  return db()<NewsChannelRow[]>`
    select c.id, c.username, c.title, c.description, c.avatar_url, c.last_fetched_at, c.last_error,
      (select count(*) from tg_posts p
        where p.channel_id = c.id and p.post_id > coalesce(r.last_read_post_id, c.baseline_post_id, 0))::int as unread,
      lp.date as last_date,
      trim(regexp_replace(regexp_replace(lp.html, '<br>', ' ', 'g'), '<[^>]+>', '', 'g')) as last_text,
      coalesce(cardinality(lp.photos) > 0 or lp.video is not null, false) as last_has_photo
    from tg_channels c
    left join tg_reads r on r.channel_id = c.id and r.reader = ${reader}
    left join lateral (select * from tg_posts p where p.channel_id = c.id order by p.post_id desc limit 1) lp on true
    order by coalesce(lp.date, c.created_at) desc`;
}

export async function getChannel(username: string): Promise<NewsChannel | null> {
  const [row] = await db()<NewsChannel[]>`
    select id, username, title, description, avatar_url, last_fetched_at, last_error
    from tg_channels where lower(username) = lower(${username})`;
  return row ?? null;
}

/** До якого поста дочитано (з урахуванням «стартової» межі каналу). */
export async function lastRead(reader: NewsReader, channelId: string): Promise<number> {
  const [row] = await db()<{ last: number }[]>`
    select coalesce(r.last_read_post_id, c.baseline_post_id, 0) as last
    from tg_channels c left join tg_reads r on r.channel_id = c.id and r.reader = ${reader}
    where c.id = ${channelId}`;
  return row?.last ?? 0;
}

/** Пости каналу від старіших до новіших: останні limit, або ті, що раніше за before. */
export async function listPosts(channelId: string, { before, limit = 40 }: { before?: number; limit?: number } = {}) {
  const sql = db();
  const rows = await sql<NewsPost[]>`
    select post_id, date, html, photos, video, poll, forwarded_from, link_preview, views
    from tg_posts where channel_id = ${channelId} ${before ? sql`and post_id < ${before}` : sql``}
    order by post_id desc limit ${limit}`;
  return rows.reverse();
}

export async function markRead(reader: NewsReader, channelId: string, postId: number): Promise<void> {
  await db()`
    insert into tg_reads (reader, channel_id, last_read_post_id) values (${reader}, ${channelId}, ${postId})
    on conflict (reader, channel_id) do update set last_read_post_id = greatest(tg_reads.last_read_post_id, excluded.last_read_post_id)`;
}

async function savePage(channelId: string, page: TgPage): Promise<void> {
  const sql = db();
  const c = page.channel;
  await sql`
    update tg_channels set title = ${c.title}, description = ${c.description}, avatar_url = ${c.avatarUrl},
      last_fetched_at = now(), last_error = null
    where id = ${channelId}`;
  for (const p of page.posts) {
    await sql`
      insert into tg_posts (channel_id, post_id, date, html, photos, video, poll, forwarded_from, link_preview, views)
      values (${channelId}, ${p.id}, ${p.date}, ${p.html}, ${sql.array(p.photos)}, ${p.video ? sql.json(p.video) : null},
        ${p.poll}, ${p.forwardedFrom}, ${p.linkPreview ? sql.json(p.linkPreview) : null}, ${p.views})
      on conflict (channel_id, post_id) do update set
        html = excluded.html, photos = excluded.photos, video = excluded.video, poll = excluded.poll,
        forwarded_from = excluded.forwarded_from, link_preview = excluded.link_preview, views = excluded.views,
        fetched_at = now()`;
  }
}

/**
 * Підтягує свіжі пости каналу. Якщо з минулого разу вийшло більше, ніж уміщує одна сторінка,
 * догружає пропущене (до 3 сторінок назад). Перший раз — ставить «стартову» межу непрочитаного.
 */
export async function refreshChannel(channel: Pick<NewsChannel, "id" | "username">): Promise<void> {
  const sql = db();
  try {
    const [{ max }] = await sql<{ max: number | null }[]>`select max(post_id) as max from tg_posts where channel_id = ${channel.id}`;
    let page = await fetchChannelPage(channel.username);
    if (!page.hasPosts) throw new Error("У каналу немає відкритої вебверсії");
    await savePage(channel.id, page);
    for (let i = 0; i < 3 && max && page.posts.length; i++) {
      const minId = Math.min(...page.posts.map((p) => p.id));
      if (minId <= max + 1) break;
      page = await fetchChannelPage(channel.username, minId);
      await savePage(channel.id, page);
    }
    await sql`
      update tg_channels set baseline_post_id = (select max(post_id) from tg_posts where channel_id = ${channel.id})
      where id = ${channel.id} and baseline_post_id is null`;
  } catch (err) {
    await sql`update tg_channels set last_error = ${String((err as Error).message).slice(0, 300)}, last_fetched_at = now() where id = ${channel.id}`;
  }
}

/** Оновлює канали, які давно не оновлювались (паралельно, не довше за timeoutMs). */
export async function refreshStale(maxAgeMinutes = 5, timeoutMs = 7000): Promise<void> {
  const stale = await db()<Pick<NewsChannel, "id" | "username">[]>`
    select id, username from tg_channels
    where last_fetched_at is null or last_fetched_at < now() - make_interval(mins => ${maxAgeMinutes})`;
  if (!stale.length) return;
  await Promise.race([Promise.all(stale.map(refreshChannel)), new Promise((r) => setTimeout(r, timeoutMs))]);
}

/** Старіші пости з Telegram (для «Показати раніші», коли в базі їх уже немає). */
export async function loadOlderFromTelegram(channel: Pick<NewsChannel, "id" | "username">, before: number): Promise<void> {
  try {
    await savePage(channel.id, await fetchChannelPage(channel.username, before));
  } catch {
    // Не вийшло — просто нічого нового.
  }
}

export async function addChannel(username: string): Promise<NewsChannel> {
  const page = await fetchChannelPage(username);
  if (!page.hasPosts) throw new Error("У цього каналу вимкнена вебверсія (t.me/s/…) — читати його так не вийде");
  const sql = db();
  const [row] = await sql<NewsChannel[]>`
    insert into tg_channels (username, position) values (${username}, (select coalesce(max(position), 0) + 1 from tg_channels))
    on conflict (username) do update set username = excluded.username
    returning id, username, title, description, avatar_url, last_fetched_at, last_error`;
  await savePage(row.id, page);
  await sql`update tg_channels set baseline_post_id = (select max(post_id) from tg_posts where channel_id = ${row.id}) where id = ${row.id} and baseline_post_id is null`;
  return (await getChannel(username))!;
}

export async function removeChannel(id: string): Promise<void> {
  await db()`delete from tg_channels where id = ${id}`;
}
