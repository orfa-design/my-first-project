import { timingSafeEqual } from "node:crypto";
import { hookKey, saveMonoItem, type MonoItem } from "@/lib/mono";

// Вебхук Monobank: банк надсилає сюди кожну нову операцію одразу після неї.
// Адреса містить секретний ключ (з MONO_TOKEN), тож чужі запити відкидаються. Банк перевіряє адресу запитом GET
// і чекає відповіді 200 протягом кількох секунд, інакше повторює і зрештою вимикає вебхук.

function validKey(key: string): boolean {
  try {
    const want = Buffer.from(hookKey());
    const got = Buffer.from(key);
    return want.length === got.length && timingSafeEqual(want, got);
  } catch {
    return false;
  }
}

export async function GET(_request: Request, { params }: RouteContext<"/api/mono/hook/[key]">) {
  const { key } = await params;
  return new Response(null, { status: validKey(key) ? 200 : 404 });
}

export async function POST(request: Request, { params }: RouteContext<"/api/mono/hook/[key]">) {
  const { key } = await params;
  if (!validKey(key)) return new Response(null, { status: 404 });
  const body = (await request.json().catch(() => null)) as { type?: string; data?: { account?: string; statementItem?: MonoItem } } | null;
  const account = body?.data?.account;
  const item = body?.data?.statementItem;
  if (body?.type === "StatementItem" && account && item?.id) {
    try {
      await saveMonoItem(account, item);
    } catch (err) {
      // Відповідаємо 200 усе одно: інакше банк повторюватиме й вимкне вебхук. Пропущене підтягне fin mono sync.
      // У журнал — лише вид помилки: повідомлення бази можуть містити дані операції.
      console.error("mono webhook: операцію не збережено", err instanceof Error ? err.name : typeof err);
    }
  }
  return new Response(null, { status: 200 });
}
