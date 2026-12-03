import { isNewsToken } from "@/lib/data/share";
import { proxyTelegramImage } from "@/lib/tg-image";

// Картинка з Telegram для секретного посилання на новини.
export async function GET(request: Request, { params }: RouteContext<"/n/[token]/img">) {
  const { token } = await params;
  if (!(await isNewsToken(token))) return new Response("Not found", { status: 404 });
  return proxyTelegramImage(new URL(request.url).searchParams.get("u"));
}
