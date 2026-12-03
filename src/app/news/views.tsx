import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/confirm-button";
import {
  getChannel,
  lastRead,
  listChannels,
  listPosts,
  loadOlderFromTelegram,
  refreshStale,
  type NewsPost,
  type NewsReader,
} from "@/lib/data/news";
import { refreshChannelAction, removeChannelAction } from "./actions";
import { AddChannel } from "./add-channel";
import { FeedReader, PostText } from "./feed-client";
import { SafeImg } from "./safe-img";
import { isTelegramUrl, stripTelegramLinks, viaSite } from "@/lib/tg-image";
import "./news.css";

// Новини в оформленні «Темна читалка»: однаково для сторінки за паролем і секретного посилання.

const COLORS = ["#e5484d", "#3e63dd", "#12a594", "#f76b15", "#8e4ec6", "#d6409f", "#0090ff"];
const colorFor = (s: string) => COLORS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

function Avatar({ title, url, size = 50 }: { title: string; url: string | null; size?: number }) {
  // url — уже адреса через сайт (viaSite).
  return (
    <span className="nw-av" style={{ width: size, height: size, background: colorFor(title) }}>
      {url ? (
        <SafeImg src={url} />
      ) : (
        [...title][0]?.toUpperCase()
      )}
    </span>
  );
}

const KYIV = "Europe/Kyiv";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: KYIV });
const hm = (d: Date) => d.toLocaleTimeString("uk-UA", { timeZone: KYIV, hour: "2-digit", minute: "2-digit", hour12: false });

/** «14:32», «вчора», «пн», «3 груд.» */
function shortWhen(d: Date | null): string {
  if (!d) return "";
  const now = new Date();
  const days = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(d))) / 86_400_000);
  if (days === 0) return hm(d);
  if (days === 1) return "вчора";
  if (days < 7) return d.toLocaleDateString("uk-UA", { timeZone: KYIV, weekday: "short" });
  return d.toLocaleDateString("uk-UA", { timeZone: KYIV, day: "numeric", month: "short" });
}

/** «сьогодні, 14:32», «вчора, 09:15», «3 грудня, 18:44» */
function fullWhen(d: Date | null): string {
  if (!d) return "";
  const days = Math.round((Date.parse(dayKey(new Date())) - Date.parse(dayKey(d))) / 86_400_000);
  const day = days === 0 ? "сьогодні" : days === 1 ? "вчора" : d.toLocaleDateString("uk-UA", { timeZone: KYIV, day: "numeric", month: "long" });
  return `${day}, ${hm(d)}`;
}

function unreadWord(n: number) {
  const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return n % 10 === 1 && n % 100 !== 11 ? "непрочитаний" : few ? "непрочитані" : "непрочитаних";
}

/** Список каналів. base — «/news» або «/n/<ключ>». */
export async function ChannelList({ base, reader, manage, footer }: { base: string; reader: NewsReader; manage: boolean; footer?: React.ReactNode }) {
  await refreshStale();
  const channels = await listChannels(reader);
  const total = channels.reduce((n, c) => n + c.unread, 0);
  const withUnread = channels.filter((c) => c.unread).length;

  return (
    <div className="nw">
      <main className="nw-wrap">
        {manage && <Link href="/" className="nw-back">← Усі розділи</Link>}
        <header className="nw-top">
          <h1>Новини</h1>
          <p>{total ? `${total} ${unreadWord(total)} у ${withUnread} ${withUnread === 1 ? "каналі" : "каналах"}` : "Усе прочитано ✓"}</p>
        </header>
        <ul className="nw-list">
          {channels.map((c) => (
            <li key={c.id}>
              <Link href={`${base}/${c.username}`} className="nw-row">
                <Avatar title={c.title ?? c.username} url={viaSite(base, c.avatar_url)} />
                <span className="nw-mid">
                  <span className="nw-l1">{c.title ?? c.username}</span>
                  <span className="nw-l2">
                    {c.last_error && !c.last_date
                      ? `⚠ ${c.last_error}`
                      : `${shortWhen(c.last_date)}${c.last_date ? " · " : ""}${c.last_text || (c.last_has_photo ? "📷 Фото" : "")}`}
                  </span>
                </span>
                <span className={`nw-badge ${c.unread ? "" : "none"}`}>{c.unread || "✓"}</span>
              </Link>
            </li>
          ))}
        </ul>
        {!channels.length && <p className="nw-empty">Каналів ще немає.</p>}
        {manage && (
          <details className="nw-manage">
            <summary>Керувати каналами</summary>
            <AddChannel />
            <ul>
              {channels.map((c) => (
                <li key={c.id}>
                  <span>{c.title ?? c.username} <small>@{c.username}</small></span>
                  <form action={removeChannelAction.bind(null, c.id)}>
                    <ConfirmButton className="nw-x" message={`Прибрати канал «${c.title ?? c.username}»?`}>×</ConfirmButton>
                  </form>
                </li>
              ))}
            </ul>
          </details>
        )}
        {footer}
      </main>
    </div>
  );
}

/** Пост. Жодних звернень телефона до Telegram: картинки — через сайт, посилань на t.me немає. */
function Post({ p, base }: { p: NewsPost; base: string }) {
  return (
    <article className="nw-post" id={`p-${p.post_id}`}>
      {p.forwarded_from && <p className="nw-fwd">↪ Переслано з {p.forwarded_from}</p>}
      {p.photos.length > 0 && (
        <div className={`nw-photos n${Math.min(p.photos.length, 4)}`}>
          {p.photos.slice(0, 4).map((src) => {
            const local = viaSite(base, src)!;
            return (
              <a key={src} href={local} target="_blank" rel="noreferrer">
                <SafeImg src={local} />
              </a>
            );
          })}
        </div>
      )}
      {p.video && (
        <div className="nw-video" style={p.video.thumb ? { backgroundImage: `url('${viaSite(base, p.video.thumb)}')` } : undefined}>
          <span>🎬 Відео{p.video.duration ? ` · ${p.video.duration}` : ""} (доступне лише в Telegram)</span>
        </div>
      )}
      {p.html && <PostText html={stripTelegramLinks(p.html)} />}
      {p.poll && <p className="nw-poll">📊 Опитування: {p.poll} (доступне лише в Telegram)</p>}
      {p.link_preview &&
        (isTelegramUrl(p.link_preview.url) ? (
          <p className="nw-lp">🔗 {p.link_preview.title ?? "Посилання на Telegram"}</p>
        ) : (
          <a className="nw-lp" href={p.link_preview.url} target="_blank" rel="noreferrer">
            🔗 {p.link_preview.title ?? p.link_preview.url}
          </a>
        ))}
      <div className="nw-meta">
        <span>{fullWhen(p.date)}</span>
        {p.views && <span>👁 {p.views}</span>}
      </div>
      <span className="nw-post-end" data-id={p.post_id} />
    </article>
  );
}

/** Стрічка одного каналу. */
export async function ChannelFeed({
  base,
  reader,
  token,
  username,
  before,
}: {
  base: string;
  reader: NewsReader;
  token: string | null;
  username: string;
  before?: number;
}) {
  const channel = await getChannel(username);
  if (!channel) notFound();
  let posts = await listPosts(channel.id, { before });
  if (before && posts.length < 10) {
    await loadOlderFromTelegram(channel, before);
    posts = await listPosts(channel.id, { before });
  }
  const read = await lastRead(reader, channel.id);
  const firstUnread = before ? undefined : posts.find((p) => p.post_id > read)?.post_id;
  const unread = before ? 0 : posts.filter((p) => p.post_id > read).length;
  const title = channel.title ?? channel.username;

  return (
    <div className="nw">
      <main className="nw-wrap">
        <header className="nw-hd">
          <Link href={base} className="nw-hd-back" aria-label="До списку каналів">←</Link>
          <Avatar title={title} url={viaSite(base, channel.avatar_url)} size={40} />
          <div>
            <b>{title}</b>
            <small>
              {unread ? `${unread} ${unreadWord(unread)}` : "усе прочитано"}
              {channel.last_fetched_at && ` · оновлено ${shortWhen(channel.last_fetched_at)}`}
            </small>
          </div>
          <form action={refreshChannelAction.bind(null, token, channel.username)}>
            <button className="nw-refresh" aria-label="Оновити">⟳</button>
          </form>
        </header>
        {posts.length > 0 && (
          <Link href={`${base}/${channel.username}?before=${posts[0].post_id}`} className="nw-older">
            Показати раніші
          </Link>
        )}
        {before && (
          <Link href={`${base}/${channel.username}`} className="nw-older">
            ↓ До найновіших
          </Link>
        )}
        <FeedReader token={token} channelId={channel.id} lastRead={before ? Number.MAX_SAFE_INTEGER : read}>
          {posts.map((p) => (
            <div key={p.post_id}>
              {p.post_id === firstUnread && <div className="nw-sep">НОВЕ</div>}
              <Post p={p} base={base} />
            </div>
          ))}
        </FeedReader>
        {!posts.length && <p className="nw-empty">{channel.last_error ? `⚠ ${channel.last_error}` : "Постів поки немає."}</p>}
      </main>
    </div>
  );
}
