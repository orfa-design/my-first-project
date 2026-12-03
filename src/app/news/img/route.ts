import { requireSession } from "@/lib/auth";
import { proxyTelegramImage } from "@/lib/tg-image";

// Картинка з Telegram для сторінки новин за паролем.
export async function GET(request: Request) {
  await requireSession();
  return proxyTelegramImage(new URL(request.url).searchParams.get("u"));
}
