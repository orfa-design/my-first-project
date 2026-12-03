// Читання публічних Telegram-каналів через їхню вебверсію t.me/s/<канал> (без акаунта й API).
// Сторінка дає ~20 останніх постів; старші — t.me/s/<канал>?before=<id>.

export type TgChannelInfo = { username: string; title: string; description: string | null; avatarUrl: string | null };

export type TgPost = {
  id: number;
  date: string | null;
  /** Безпечний HTML: лише <br>, <b>, <i>, <u>, <s>, <code>, <pre>, <blockquote>, <a href>. */
  html: string;
  photos: string[];
  video: { thumb: string | null; duration: string | null } | null;
  poll: string | null;
  forwardedFrom: string | null;
  linkPreview: { title: string | null; url: string } | null;
  views: string | null;
};

export type TgPage = { channel: TgChannelInfo; posts: TgPost[]; hasPosts: boolean };

const UA = "Mozilla/5.0 (compatible; MyNews/1.0)";

/** «@name», «t.me/name», «https://t.me/s/name» → «name». null — якщо це не ім'я каналу. */
export function channelUsername(input: string): string | null {
  const m = /^(?:@|(?:https?:\/\/)?(?:www\.)?t(?:elegram)?\.me\/(?:s\/)?)?([A-Za-z][A-Za-z0-9_]{3,31})\/?$/.exec(input.trim());
  return m ? m[1] : null;
}

const decodeEntities = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const stripTags = (html: string) => decodeEntities(html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();

const ALLOWED = new Set(["b", "strong", "i", "em", "u", "s", "del", "code", "pre", "blockquote"]);

/**
 * Перетворює HTML тексту поста на безпечний: лишає кілька тегів форматування без атрибутів
 * і посилання http(s); решту тегів прибирає, текст лишає (екранований).
 */
export function sanitizeHtml(html: string): string {
  let out = "";
  const re = /<(\/?)([a-z0-9-]+)([^>]*)>|([^<]+)/gi;
  const open: string[] = [];
  for (let m; (m = re.exec(html)); ) {
    if (m[4] !== undefined) {
      out += escapeHtml(decodeEntities(m[4]));
      continue;
    }
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase();
    if (tag === "br") {
      out += "<br>";
    } else if (tag === "a") {
      if (closing) {
        if (open.includes("a")) {
          out += "</a>";
          open.splice(open.lastIndexOf("a"), 1);
        }
      } else {
        const href = /\bhref="([^"]*)"/i.exec(m[3])?.[1];
        const url = href ? decodeEntities(href) : "";
        if (/^https?:\/\//i.test(url)) {
          out += `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">`;
          open.push("a");
        }
      }
    } else if (ALLOWED.has(tag)) {
      const t = tag === "strong" ? "b" : tag === "em" ? "i" : tag === "del" ? "s" : tag;
      if (closing) {
        const at = open.lastIndexOf(t);
        if (at !== -1) {
          out += `</${t}>`;
          open.splice(at, 1);
        }
      } else {
        out += `<${t}>`;
        open.push(t);
      }
    }
  }
  while (open.length) out += `</${open.pop()}>`;
  return out.replace(/^(<br>)+|(<br>)+$/g, "");
}

const bg = (s: string) => /background-image:url\('([^']+)'\)/.exec(s)?.[1] ?? null;
const abs = (u: string | null) => (u && u.startsWith("//") ? `https:${u}` : u);

function parsePost(chunk: string): TgPost | null {
  if (chunk.includes("service_message")) return null;
  const id = Number(/data-post="[^"/]+\/(\d+)"/.exec(chunk)?.[1]);
  if (!id) return null;

  const text = /<div class="tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/.exec(chunk)?.[1] ?? "";
  const photos = [...chunk.matchAll(/class="tgme_widget_message_photo_wrap[^"]*"[^>]*style="([^"]*)"/g)]
    .map((m) => abs(bg(m[1])))
    .filter((u): u is string => Boolean(u));
  const hasVideo = /tgme_widget_message_video_player|tgme_widget_message_roundvideo/.test(chunk);
  const videoThumb = /class="tgme_widget_message_video_thumb"[^>]*style="([^"]*)"/.exec(chunk)?.[1];
  const duration = /class="message_video_duration[^"]*">([^<]+)</.exec(chunk)?.[1] ?? null;
  const poll = /class="tgme_widget_message_poll_question"[^>]*>([\s\S]*?)<\/div>/.exec(chunk)?.[1];
  const fwd = /class="tgme_widget_message_forwarded_from[^"]*"[^>]*>[\s\S]*?class="tgme_widget_message_forwarded_from_name"[^>]*>([\s\S]*?)<\/a>/.exec(chunk)?.[1];
  const lp = /class="tgme_widget_message_link_preview" href="([^"]+)"[\s\S]*?(?:class="link_preview_title"[^>]*>([\s\S]*?)<\/div>)?/.exec(chunk);

  return {
    id,
    date: /<time datetime="([^"]+)"/.exec(chunk)?.[1] ?? null,
    html: sanitizeHtml(text),
    photos,
    video: hasVideo ? { thumb: abs(videoThumb ? bg(videoThumb) : null), duration } : null,
    poll: poll ? stripTags(poll) : null,
    forwardedFrom: fwd ? stripTags(fwd) : null,
    linkPreview: lp ? { url: decodeEntities(lp[1]), title: lp[2] ? stripTags(lp[2]) : null } : null,
    views: /class="tgme_widget_message_views">([^<]+)</.exec(chunk)?.[1] ?? null,
  };
}

export function parseChannelPage(html: string, username: string): TgPage {
  const title =
    /class="tgme_channel_info_header_title"[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/.exec(html)?.[1] ??
    /class="tgme_page_title"[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/.exec(html)?.[1] ??
    username;
  const avatar = /class="tgme_page_photo_image[^"]*"[^>]*>\s*<img src="([^"]+)"/.exec(html)?.[1] ?? null;
  const description = /class="tgme_channel_info_description"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1];
  const chunks = html.split('class="tgme_widget_message_wrap').slice(1);
  const posts = chunks.map(parsePost).filter((p): p is TgPost => p !== null);
  return {
    channel: { username, title: stripTags(title), description: description ? stripTags(description) : null, avatarUrl: abs(avatar) },
    posts,
    hasPosts: chunks.length > 0,
  };
}

/** Завантажує сторінку каналу (останні пости або ті, що раніше за before). */
export async function fetchChannelPage(username: string, before?: number): Promise<TgPage> {
  const url = `https://t.me/s/${encodeURIComponent(username)}${before ? `?before=${before}` : ""}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { "user-agent": UA, "accept-language": "uk,en;q=0.8" } });
  if (!res.ok) throw new Error(`Telegram відповів ${res.status}`);
  return parseChannelPage(await res.text(), username);
}
