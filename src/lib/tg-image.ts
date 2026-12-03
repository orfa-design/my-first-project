// Картинки з Telegram віддаються через сайт: телефон читача не з'єднується з серверами Telegram.
// Дозволені лише хости картинок Telegram — це не відкритий проксі.

const ALLOWED_HOST = /^(cdn\d*\.telesco\.pe|cdn\d*-telegram-org\.akamaized\.net|telegram\.org)$/i;
const MAX_BYTES = 8 * 1024 * 1024;

/** Адреса картинки через сайт; base — «/news» або «/n/<ключ>». */
export const viaSite = (base: string, url: string | null) => (url ? `${base}/img?u=${encodeURIComponent(url)}` : null);

export async function proxyTelegramImage(raw: string | null): Promise<Response> {
  let url: URL;
  try {
    url = new URL(raw ?? "");
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (url.protocol !== "https:" || !ALLOWED_HOST.test(url.hostname)) return new Response("Forbidden", { status: 403 });
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { "user-agent": "Mozilla/5.0 (compatible; MyNews/1.0)" } });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) return new Response("Not found", { status: 404 });
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return new Response("Too large", { status: 413 });
    return new Response(body, {
      headers: {
        "content-type": type,
        // Картинка за цією адресою не змінюється — хай кешується в браузері й на CDN Vercel.
        "cache-control": "public, max-age=604800, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

/** Посилання на Telegram у тексті поста стають звичайним текстом (щоб нічого не відкрило t.me). */
export function stripTelegramLinks(html: string): string {
  return html.replace(/<a href="https?:\/\/(?:www\.)?(?:t\.me|telegram\.me|telegram\.org)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi, "<span>$1</span>");
}

export const isTelegramUrl = (u: string) => /^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me|telegram\.org)(\/|$)/i.test(u);
