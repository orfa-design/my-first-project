import { createHash } from "node:crypto";
import { db } from "./db";
import { createTransaction, FinRefError, findDuplicateTransactions } from "./data/finance";
import { TIME_ZONE } from "./dates";

// Monobank, особистий API (https://api.monobank.ua/docs/): рахунки, виписка, вебхук.
// Ключ — змінна середовища MONO_TOKEN (лише на сервері). Ліміт банку: 1 запит виписки на 60 с.

const API = "https://api.monobank.ua";

type MonoAccount = { id: string; type: string; currencyCode: number; balance: number };
type MonoClient = { name: string; webHookUrl?: string; accounts: MonoAccount[] };
export type MonoItem = {
  id: string;
  time: number;
  description: string;
  mcc?: number;
  hold?: boolean;
  /** Сума в валюті рахунку (копійки гривні — рахунки в нас лише гривневі). */
  amount: number;
  /** Сума й валюта самої покупки (за кордоном — євро тощо). */
  operationAmount?: number;
  currencyCode: number;
  comment?: string;
};

/** Назви рахунків на сайті для типів карток Monobank. */
const ACCOUNT_NAMES: Record<string, string> = { black: "Mono Чорна", white: "Mono Біла" };
const UAH = 980;

function token(): string {
  const t = process.env.MONO_TOKEN?.trim();
  if (!t) throw new FinRefError("MONO_TOKEN не задано: додайте ключ Monobank у змінні середовища сайту на Vercel");
  return t;
}

/** Секретна частина адреси вебхука: без неї чужі запити не приймаються. */
export function hookKey(): string {
  return createHash("sha256").update(`mono-hook:${token()}`).digest("hex").slice(0, 32);
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { "X-Token": token(), "content-type": "application/json" }, cache: "no-store" });
  if (res.status === 429) throw new FinRefError("Monobank просить почекати: не частіше одного запиту на хвилину");
  if (!res.ok) throw new FinRefError(`Monobank відповів ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Рахунки Monobank (без номерів карток) і чи вони вже прив'язані до рахунків сайту. */
export async function monoAccounts() {
  const client = await call<MonoClient>("/personal/client-info");
  const linked = await db()<{ name: string; external_id: string }[]>`select name, external_id from fin_accounts where external_id is not null`;
  return {
    webhook: client.webHookUrl || null,
    accounts: client.accounts.map((a) => ({
      type: a.type,
      currency: a.currencyCode === UAH ? "UAH" : a.currencyCode,
      linked_to: linked.find((l) => l.external_id === a.id)?.name ?? null,
    })),
  };
}

/**
 * Прив'язати гривневі Чорну й Білу картки до рахунків сайту (black → «Mono Чорна», white → «Mono Біла»).
 * Інші картки (валютні, «Зроблено в Україні», ФОП) не ведемо — так вирішила власниця.
 */
export async function monoConnect() {
  const client = await call<MonoClient>("/personal/client-info");
  const sql = db();
  const result = [];
  for (const a of client.accounts.filter((x) => x.currencyCode === UAH && x.type in ACCOUNT_NAMES)) {
    const name = ACCOUNT_NAMES[a.type];
    await sql`
      insert into fin_accounts (name, source, external_id) values (${name}, 'mono', ${a.id})
      on conflict (lower(name)) do update set source = 'mono', external_id = excluded.external_id`;
    result.push({ type: a.type, account: name });
  }
  // Прив'язки до інших карток (лишилися від попередньої версії) знімаємо;
  // порожній рахунок, створений для такої картки, видаляємо.
  const kept = client.accounts.filter((x) => x.currencyCode === UAH && x.type in ACCOUNT_NAMES).map((a) => a.id);
  await sql`
    delete from fin_accounts a where a.source = 'mono' and a.external_id is not null and a.external_id <> all(${kept}::text[])
      and not exists (select 1 from fin_transactions t where t.account_id = a.id)`;
  await sql`update fin_accounts set external_id = null where external_id is not null and external_id <> all(${kept}::text[])`;
  return result;
}

/** Попросити Monobank надсилати кожну нову операцію на сайт. */
export async function monoSetWebhook(siteUrl: string) {
  const url = new URL(`/api/mono/hook/${hookKey()}`, siteUrl).toString();
  await call("/personal/webhook", { method: "POST", body: JSON.stringify({ webHookUrl: url }) });
  return { webhook: url.replace(hookKey(), "…") };
}

const kyivParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function kyivDateTime(unix: number): { date: string; time: string } {
  const p = Object.fromEntries(kyivParts.formatToParts(new Date(unix * 1000)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export type SaveResult = "added" | "linked" | "skipped";

const CURRENCY: Record<number, string> = { 978: "€", 840: "$", 826: "£", 985: "zł", 203: "Kč", 348: "Ft", 946: "lei", 756: "CHF" };

/** Покупка в іншій валюті — сума в ній для нотатки («23,50 €»). */
function foreignAmount(item: MonoItem): string | null {
  if (item.currencyCode === UAH || !item.operationAmount) return null;
  const n = (Math.abs(item.operationAmount) / 100).toFixed(2).replace(".", ",");
  const cur = CURRENCY[item.currencyCode];
  return cur ? `${n} ${cur}` : `${n} (валюта ${item.currencyCode})`;
}

/**
 * Зберегти операцію Monobank. Уже є з тим самим id — пропуск. Є така сама, внесена зі скріна
 * (той день, сума, рахунок, без id банку), — їй додається id банку замість нової операції.
 */
export async function saveMonoItem(accountExternalId: string, item: MonoItem): Promise<SaveResult> {
  const sql = db();
  const [account] = await sql<{ id: string; name: string }[]>`select id, name from fin_accounts where external_id = ${accountExternalId}`;
  // currencyCode — валюта покупки, не рахунку: покупку в євро банк присилає з сумою в гривнях (amount).
  // Валютні рахунки не прив'язуємо (див. monoConnect), тож тут рахунок завжди гривневий.
  if (!account || item.amount === 0) return "skipped";
  const [known] = await sql<{ id: string }[]>`select id from fin_transactions where external_id = ${item.id}`;
  if (known) return "skipped";

  const { date, time } = kyivDateTime(item.time);
  const amount = Math.abs(item.amount);
  const fromScreenshot = (await findDuplicateTransactions({ date, amount, account: account.name })).filter((t) => t.source !== "mono");
  if (fromScreenshot.length) {
    const [twin] = await sql<{ id: string }[]>`
      select id from fin_transactions where id in ${sql(fromScreenshot.map((t) => t.id))} and external_id is null limit 1`;
    if (twin) {
      await sql`update fin_transactions set external_id = ${item.id}, mcc = ${item.mcc ?? null}, occurred_time = ${time}, updated_at = now() where id = ${twin.id}`;
      return "linked";
    }
  }

  await createTransaction(
    {
      date,
      time,
      amount,
      kind: item.amount < 0 ? "expense" : "income",
      account: account.name,
      description: item.description.replace(/\s+/g, " ").trim(),
      mcc: item.mcc ?? null,
      note: [item.comment?.trim(), foreignAmount(item)].filter(Boolean).join(" · ") || null,
      source: "mono",
      external_id: item.id,
      from_partner: false,
      needs_review: false,
    },
    { force: true },
  );
  return "added";
}

/**
 * Підтягнути виписку одного рахунку (до 31 дня за запит — обмеження банку).
 * Повертає, з якої дати продовжувати наступним запитом (не раніше ніж за хвилину).
 */
export async function monoSync(accountName: string, from?: string) {
  const sql = db();
  const [account] = await sql<{ name: string; external_id: string | null }[]>`
    select name, external_id from fin_accounts where lower(name) = lower(${accountName}) or external_id = ${accountName}`;
  if (!account?.external_id) throw new FinRefError(`Рахунок «${accountName}» не прив'язаний до Monobank: спершу fin mono connect`);

  // Без дати — від останньої операції з банку (з запасом у 2 дні) або за останні 31 день.
  let start: number;
  if (from) start = Date.parse(`${from}T00:00:00+02:00`) / 1000;
  else {
    const [last] = await sql<{ t: string | null }[]>`
      select max(occurred_on)::text as t from fin_transactions t join fin_accounts a on a.id = t.account_id
      where a.external_id = ${account.external_id} and t.source = 'mono'`;
    start = last.t ? Date.parse(`${last.t}T00:00:00+02:00`) / 1000 - 2 * 86400 : Date.now() / 1000 - 31 * 86400;
  }
  start = Math.floor(start);
  const end = Math.min(start + 31 * 86400, Math.floor(Date.now() / 1000));
  const items = await call<MonoItem[]>(`/personal/statement/${account.external_id}/${start}/${end}`);

  const counts: Record<SaveResult, number> = { added: 0, linked: 0, skipped: 0 };
  // Банк віддає новіші першими; зберігаємо від старих до нових.
  for (const item of [...items].reverse()) counts[await saveMonoItem(account.external_id, item)]++;
  const done = end >= Math.floor(Date.now() / 1000) - 60;
  return {
    account: account.name,
    from: kyivDateTime(start).date,
    to: kyivDateTime(end).date,
    ...counts,
    next_from: done ? null : kyivDateTime(end).date,
  };
}
