import type postgres from "postgres";
import { db } from "../db";
import { addDays, daysBetween } from "../dates";
import { isUuid } from "../ids";
import type {
  FinCategoryInput,
  FinLimitGroupInput,
  FinLimitGroupPatch,
  FinPlannedInput,
  FinPlannedPatch,
  FinRecurringInput,
  FinRecurringPatch,
  FinRuleInput,
  FinTxInput,
  FinTagInput,
  FinTagPatch,
  FinTxPatch,
} from "../schemas";
import type { FinAccount, FinCategory, FinKind, FinLimit, FinLimitGroup, FinPlan, FinPlanItem, FinPlanned, FinRecurring, FinRule, FinTag, FinTransaction } from "../types";

// Фінанси (docs/FINANCE.md): операції, категорії у два рівні, правила, регулярні платежі, огляд місяця.
// Усі суми — у копійках.

/** Не знайдено те, на що посилаються (категорію, рахунок, запис) або посилання неоднозначне. */
export class FinRefError extends Error {}

// ───────────── Місяці

/** «2026-12» → перший день місяця й перший день наступного. */
export function monthRange(month: string): { start: string; end: string; days: number } {
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01`;
  const end = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return { start, end, days: daysBetween(start, end) };
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** Та сама дата через n місяців; 31 → останній день коротшого місяця. */
export function addMonths(isoDate: string, n: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

// ───────────── Рахунки

export async function listAccounts(): Promise<FinAccount[]> {
  return db()<FinAccount[]>`select id, name, source from fin_accounts order by created_at, name`;
}

/** Рахунок за назвою (без регістру); новий створюється. */
async function accountId(sql: postgres.Sql, name: string | null | undefined): Promise<string | null | undefined> {
  if (name === undefined) return undefined;
  if (name === null) return null;
  if (isUuid(name)) return name;
  const [row] = await sql<{ id: string }[]>`
    insert into fin_accounts (name) values (${name})
    on conflict (lower(name)) do update set name = fin_accounts.name
    returning id`;
  return row.id;
}

// ───────────── Категорії

export async function listCategories(): Promise<FinCategory[]> {
  return db()<FinCategory[]>`
    select c.id, c.name, c.kind, c.parent_id,
      case when p.id is null then c.name else p.name || ' / ' || c.name end as path,
      (select count(*) from fin_transactions t where t.category_id = c.id)::int as uses
    from fin_categories c left join fin_categories p on p.id = c.parent_id
    order by c.kind, lower(coalesce(p.name, c.name)), c.parent_id nulls first, lower(c.name)`;
}

/**
 * Категорія за посиланням: id, «Група / Підкатегорія» або назва (група чи підкатегорія).
 * kind обмежує пошук, якщо назва є і серед витрат, і серед доходів.
 */
export async function resolveCategory(ref: string, kind?: "expense" | "income"): Promise<FinCategory> {
  const all = await listCategories();
  if (isUuid(ref)) {
    const byId = all.find((c) => c.id === ref);
    if (!byId) throw new FinRefError(`Категорію ${ref} не знайдено`);
    return byId;
  }
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s*\/\s*/g, " / ");
  const want = norm(ref);
  let found = all.filter((c) => norm(c.path) === want);
  if (!found.length) found = all.filter((c) => c.name.toLowerCase() === want);
  if (found.length > 1 && kind) found = found.filter((c) => c.kind === kind);
  if (found.length === 1) return found[0];
  if (found.length > 1) throw new FinRefError(`Категорія «${ref}» неоднозначна: ${found.map((c) => c.path).join(", ")}`);
  throw new FinRefError(`Категорію «${ref}» не знайдено. Створіть її: fin category add`);
}

/** Категорії доходів — для доходів; решта (витрати, повернення) — категорії витрат. */
const kindOfTx = (kind: FinKind | undefined | null) => (kind === "income" ? "income" : "expense");

export async function createCategory(input: FinCategoryInput): Promise<FinCategory> {
  const sql = db();
  let parentId: string | null = null;
  if (input.parent) {
    // Група: наявна з такою назвою або нова.
    const [group] = await sql<{ id: string }[]>`
      select id from fin_categories
      where kind = ${input.kind} and parent_id is null and lower(name) = lower(${input.parent})`;
    parentId = group?.id ?? (await sql<{ id: string }[]>`
      insert into fin_categories (name, kind) values (${input.parent}, ${input.kind}) returning id`)[0].id;
  }
  const [existing] = await sql<{ id: string }[]>`
    select id from fin_categories
    where kind = ${input.kind} and parent_id is not distinct from ${parentId} and lower(name) = lower(${input.name})`;
  const id =
    existing?.id ??
    (await sql<{ id: string }[]>`
      insert into fin_categories (name, kind, parent_id) values (${input.name}, ${input.kind}, ${parentId}) returning id`)[0].id;
  return (await listCategories()).find((c) => c.id === id)!;
}

/** Перейменувати; якщо поруч уже є категорія з такою назвою — категорії зливаються. */
export async function renameCategory(id: string, name: string): Promise<FinCategory> {
  const sql = db();
  const merged = await sql.begin(async (tx) => {
    const [cat] = await tx<{ id: string; kind: string; parent_id: string | null }[]>`
      select id, kind, parent_id from fin_categories where id = ${id}`;
    if (!cat) throw new FinRefError("Категорію не знайдено");
    const [into] = await tx<{ id: string }[]>`
      select id from fin_categories
      where kind = ${cat.kind} and parent_id is not distinct from ${cat.parent_id} and lower(name) = lower(${name}) and id <> ${id}`;
    if (!into) {
      await tx`update fin_categories set name = ${name} where id = ${id}`;
      return id;
    }
    await mergeInto(tx, id, into.id);
    return into.id;
  });
  return (await listCategories()).find((c) => c.id === merged)!;
}

/** Злити категорію from в into: операції, правила, платежі й підкатегорії переходять. */
export async function mergeCategory(fromId: string, intoId: string): Promise<FinCategory> {
  if (fromId === intoId) throw new FinRefError("Це та сама категорія");
  await db().begin((tx) => mergeInto(tx, fromId, intoId));
  return (await listCategories()).find((c) => c.id === intoId)!;
}

async function mergeInto(tx: postgres.TransactionSql, fromId: string, intoId: string) {
  await tx`update fin_transactions set category_id = ${intoId} where category_id = ${fromId}`;
  await tx`update fin_recurring set category_id = ${intoId} where category_id = ${fromId}`;
  await tx`update fin_rules set category_id = ${intoId} where category_id = ${fromId}`;
  // Підкатегорії переносяться; однойменні — зливаються рекурсивно.
  const children = await tx<{ id: string; name: string }[]>`select id, name from fin_categories where parent_id = ${fromId}`;
  for (const child of children) {
    const [twin] = await tx<{ id: string }[]>`
      select id from fin_categories where parent_id = ${intoId} and lower(name) = lower(${child.name})`;
    if (twin) await mergeInto(tx, child.id, twin.id);
    else await tx`update fin_categories set parent_id = ${intoId} where id = ${child.id}`;
  }
  await tx`delete from fin_categories where id = ${fromId}`;
}

/** Перенести в іншу групу (parent — назва чи id групи) або зробити групою (null). */
export async function moveCategory(id: string, parent: string | null): Promise<FinCategory> {
  const sql = db();
  const all = await listCategories();
  const cat = all.find((c) => c.id === id);
  if (!cat) throw new FinRefError("Категорію не знайдено");
  let parentId: string | null = null;
  if (parent) {
    const group = all.find((c) => c.kind === cat.kind && !c.parent_id && (c.id === parent || c.name.toLowerCase() === parent.trim().toLowerCase()));
    parentId = group?.id ?? (await createCategory({ name: parent, kind: cat.kind, parent: null })).id;
    if (parentId === id) throw new FinRefError("Категорія не може бути у власній групі");
    if (all.some((c) => c.parent_id === id)) throw new FinRefError("У категорії є підкатегорії — спершу перенесіть їх");
  }
  const [twin] = await sql<{ id: string }[]>`
    select id from fin_categories
    where kind = ${cat.kind} and parent_id is not distinct from ${parentId} and lower(name) = lower(${cat.name}) and id <> ${id}`;
  if (twin) return mergeCategory(id, twin.id);
  await sql`update fin_categories set parent_id = ${parentId} where id = ${id}`;
  return (await listCategories()).find((c) => c.id === id)!;
}

/** Видалити; операції стають «Нерозібраними». Групу з підкатегоріями — не можна. */
export async function deleteCategory(id: string): Promise<void> {
  const sql = db();
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from fin_categories where parent_id = ${id}`;
  if (n) throw new FinRefError("У групі є підкатегорії — спершу перенесіть або видаліть їх");
  await sql`delete from fin_categories where id = ${id}`;
}

// ───────────── Правила

export async function listRules(): Promise<FinRule[]> {
  return db()<FinRule[]>`
    select r.id, r.pattern, r.category_id, r.kind,
      case when p.id is null then c.name else p.name || ' / ' || c.name end as category
    from fin_rules r
    left join fin_categories c on c.id = r.category_id
    left join fin_categories p on p.id = c.parent_id
    order by r.pattern`;
}

/** Додати чи оновити правило з тим самим шаблоном. */
export async function saveRule(input: FinRuleInput): Promise<FinRule> {
  const categoryId = input.category ? (await resolveCategory(input.category, kindOfTx(input.kind ?? undefined))).id : null;
  if (!categoryId && !input.kind) throw new FinRefError("Правило має задавати категорію або тип");
  const sql = db();
  const [{ id }] = await sql<{ id: string }[]>`
    insert into fin_rules (pattern, category_id, kind) values (${input.pattern}, ${categoryId}, ${input.kind ?? null})
    on conflict (pattern) do update set category_id = excluded.category_id, kind = excluded.kind
    returning id`;
  return (await listRules()).find((r) => r.id === id)!;
}

export async function deleteRule(id: string): Promise<void> {
  await db()`delete from fin_rules where id = ${id}`;
}

/** Найдовший шаблон, що міститься в описі. */
async function matchRule(sql: postgres.Sql, description: string): Promise<{ category_id: string | null; kind: FinKind | null } | null> {
  if (!description.trim()) return null;
  const [rule] = await sql<{ category_id: string | null; kind: FinKind | null }[]>`
    select category_id, kind from fin_rules
    where position(pattern in lower(${description})) > 0
    order by length(pattern) desc limit 1`;
  return rule ?? null;
}

/**
 * Застосувати правила до операцій без категорії. Повертає, скільки розкладено.
 * Одним запитом: для кожної операції — найдовший шаблон, що міститься в описі (як matchRule).
 */
export async function applyRules(): Promise<{ categorized: number }> {
  const rows = await db()`
    with m as (
      select t.id, r.category_id, r.kind
      from fin_transactions t
      cross join lateral (
        select category_id, kind from fin_rules
        where position(pattern in lower(t.description)) > 0
        order by length(pattern) desc limit 1
      ) r
      where t.category_id is null and t.kind in ('expense', 'refund', 'income') and btrim(t.description) <> ''
    )
    update fin_transactions t set category_id = m.category_id, kind = coalesce(m.kind, t.kind), updated_at = now()
    from m where t.id = m.id
    returning t.id`;
  return { categorized: rows.length };
}

// ───────────── Операції

const txColumns = (sql: postgres.Sql) => sql`
  t.id, t.occurred_on, to_char(t.occurred_time, 'HH24:MI') as occurred_time, t.amount::int as amount, t.kind,
  t.account_id, a.name as account, t.description, t.mcc, t.category_id,
  case when p.id is null then c.name else p.name || ' / ' || c.name end as category,
  t.from_partner, t.note, t.source, t.recurring_id, t.needs_review, t.refund_of, t.tag_id, g.name as tag, t.invest, t.investment_id,
  to_char(t.budget_month, 'YYYY-MM') as budget_month, to_char(g.start_date, 'YYYY-MM') as tag_month,
  coalesce((select sum(r.amount) from fin_transactions r where r.refund_of = t.id and r.kind = 'refund'), 0)::int as refunded`;

/**
 * Як рахувати місяць операції: «events» — за подіями (вручну віднесений місяць, інакше місяць початку
 * мітки з датами, інакше дата операції); «card» — за датою списання. Потрібен join мітки як g.
 */
export type FinBasis = "events" | "card";
const txMonthDate = (sql: postgres.Sql, basis: FinBasis = "events") =>
  basis === "card" ? sql`t.occurred_on` : sql`coalesce(t.budget_month, date_trunc('month', g.start_date)::date, t.occurred_on)`;

const txFrom = (sql: postgres.Sql) => sql`
  fin_transactions t
  left join fin_accounts a on a.id = t.account_id
  left join fin_categories c on c.id = t.category_id
  left join fin_categories p on p.id = c.parent_id
  left join fin_tags g on g.id = t.tag_id`;

export type TxFilter = {
  month?: string;
  /** Як рахувати місяць (типово — за подіями). */
  basis?: FinBasis;
  /** Категорія або група (з підкатегоріями). */
  categoryId?: string;
  /** Уся група цієї категорії (сама група й усі її підкатегорії) — для перемикача підкатегорій. */
  categoryFamilyOf?: string;
  uncategorized?: boolean;
  kind?: FinKind;
  q?: string;
  needsReview?: boolean;
  tagId?: string;
  /** Інвестиції: вкладення, повернення вкладеного і купони. */
  invest?: boolean;
  limit?: number;
};

export async function listTransactions(f: TxFilter = {}): Promise<FinTransaction[]> {
  const sql = db();
  const range = f.month ? monthRange(f.month) : null;
  return sql<FinTransaction[]>`
    select ${txColumns(sql)} from ${txFrom(sql)}
    where true
      ${range ? sql`and ${txMonthDate(sql, f.basis)} >= ${range.start} and ${txMonthDate(sql, f.basis)} < ${range.end}` : sql``}
      ${f.categoryId ? sql`and (t.category_id = ${f.categoryId} or c.parent_id = ${f.categoryId})` : sql``}
      ${f.categoryFamilyOf ? sql`and coalesce(c.parent_id, c.id) = (select coalesce(parent_id, id) from fin_categories where id = ${f.categoryFamilyOf})` : sql``}
      ${f.uncategorized ? sql`and t.category_id is null and t.kind in ('expense', 'income')` : sql``}
      ${f.kind ? sql`and t.kind = ${f.kind}` : sql``}
      ${f.needsReview ? sql`and t.needs_review` : sql``}
      ${f.tagId ? sql`and t.tag_id = ${f.tagId}` : sql``}
      ${f.invest ? sql`and (t.invest is not null or (t.kind = 'income' and ${isCoupon(sql)}))` : sql``}
      ${f.q ? sql`and (t.description ilike ${"%" + f.q + "%"} or t.note ilike ${"%" + f.q + "%"})` : sql``}
    order by t.occurred_on desc, t.occurred_time desc nulls last, t.created_at desc
    limit ${f.limit ?? 500}`;
}

export async function getTransaction(id: string): Promise<FinTransaction | null> {
  const sql = db();
  const [row] = await sql<FinTransaction[]>`select ${txColumns(sql)} from ${txFrom(sql)} where t.id = ${id}`;
  return row ?? null;
}

/** Ймовірні дублікати: той самий день і сума, той самий рахунок (якщо відомий) і схожий опис. */
export async function findDuplicateTransactions(input: { date: string; amount: number; account?: string | null; description?: string }): Promise<FinTransaction[]> {
  const sql = db();
  const acc = input.account ? await accountId(sql, input.account) : null;
  const desc = (input.description ?? "").trim().toLowerCase();
  const rows = await sql<FinTransaction[]>`
    select ${txColumns(sql)} from ${txFrom(sql)}
    where t.occurred_on = ${input.date} and t.amount = ${input.amount}
      ${acc ? sql`and (t.account_id = ${acc} or t.account_id is null)` : sql``}`;
  return rows.filter((r) => {
    const d = r.description.trim().toLowerCase();
    return !desc || !d || d === desc || d.includes(desc) || desc.includes(d);
  });
}

/** Поля операції для бази: назви категорії й рахунку → id, дата → occurred_on. */
async function txRow(sql: postgres.Sql, input: FinTxPatch & { external_id?: string | null }) {
  const { date, time, account, category, tag, ...rest } = input;
  const row: Record<string, unknown> = { ...rest };
  if (tag !== undefined) row.tag_id = tag ? (await resolveTag(tag)).id : null;
  // Інвестиція — завжди переказ «між своїми» без категорії; інший тип знімає позначку.
  if (input.invest) Object.assign(row, { kind: "transfer", ...(category === undefined ? { category_id: null } : {}) });
  else if (input.kind && input.kind !== "transfer" && input.invest === undefined) row.invest = null;
  if (date !== undefined) row.occurred_on = date;
  if (time !== undefined) row.occurred_time = time;
  const acc = await accountId(sql, account);
  if (acc !== undefined) row.account_id = acc;
  if (category !== undefined) row.category_id = category ? (await resolveCategory(category, kindOfTx(input.kind))).id : null;
  // Повернення за конкретну витрату бере її категорію (якщо категорію не задано явно).
  if (input.refund_of && category === undefined) {
    const [orig] = await sql<{ category_id: string | null }[]>`select category_id from fin_transactions where id = ${input.refund_of}`;
    if (orig) row.category_id = orig.category_id;
  }
  // …і її мітку (повернення Дани за квиток — у бюджеті тієї самої поїздки).
  if (input.refund_of && tag === undefined) {
    const [orig] = await sql<{ tag_id: string | null }[]>`select tag_id from fin_transactions where id = ${input.refund_of}`;
    if (orig?.tag_id) row.tag_id = orig.tag_id;
  }
  return row;
}

export type CreateTxResult = { created: FinTransaction } | { duplicates: FinTransaction[] };

/** Додати операцію. Без force — відмова, якщо схожа вже є. Без категорії — пробуємо правила. */
export async function createTransaction(input: FinTxInput, opts: { force?: boolean } = {}): Promise<CreateTxResult> {
  const sql = db();
  if (input.external_id) {
    const [same] = await sql<{ id: string }[]>`select id from fin_transactions where external_id = ${input.external_id}`;
    if (same) return { duplicates: [(await getTransaction(same.id))!] };
  }
  if (!opts.force) {
    const dups = await findDuplicateTransactions({ date: input.date, amount: input.amount, account: input.account, description: input.description });
    if (dups.length) return { duplicates: dups };
  }
  const row = await txRow(sql, input);
  // Купівля чи погашення облігацій з виписки — вкладення / повернення вкладеного, а не витрата чи дохід.
  const inv = input.invest === undefined ? guessInvest(input.description) : null;
  if (inv) Object.assign(row, { kind: "transfer", invest: inv });
  // Код облігації (ISIN) в описі — до її позиції (нова — створюється, якщо це вкладення, погашення чи купон).
  if (row.investment_id === undefined) {
    const isin = isinOf(input.description);
    if (isin) {
      const coupon = /відсотк|купон/i.test(input.description);
      const pos = await findInvestment(sql, isin, Boolean(row.invest) || coupon);
      if (pos) row.investment_id = pos;
    }
  }
  if (!row.category_id && row.kind !== "transfer" && row.kind !== "ignored") {
    const rule = await matchRule(sql, input.description);
    if (rule) {
      row.category_id = rule.category_id;
      if (rule.kind) row.kind = rule.kind;
    }
  }
  if (row.kind === "refund" && !row.refund_of) {
    const guess = await guessRefundOf(sql, { date: input.date, time: input.time ?? null, amount: input.amount, description: input.description });
    if (guess) Object.assign(row, { refund_of: guess.id, category_id: guess.category_id ?? row.category_id ?? null, needs_review: true });
  }
  const [{ id }] = await sql<{ id: string }[]>`insert into fin_transactions ${sql(row)} returning id`;
  if (!input.recurring_id && row.kind === "expense") {
    if (!(await linkRecurring(sql, id))) await linkPlanned(sql, id);
  }
  else if (input.recurring_id) await advanceRecurring(sql, input.recurring_id, id);
  return { created: (await getTransaction(id))! };
}

/**
 * Здогадка, за яку витрату повернули гроші: друзі за спільне («Від: …») — витрата за 0–3 дні до того,
 * що більша за повернення (не більш ніж ушестеро); найближча в часі. Скасування й повернення
 * магазину — витрата з тією самою назвою за 14 днів. Позначається «перевірити».
 */
/**
 * Здогадка, за яку витрату повернення. Витрата завжди НЕ пізніша за повернення (той самий день — за часом).
 * «Скасування. X» / «Повернення коштів, X» — остання витрата в X за 14 днів, не менша за повернення.
 * «Від: …» (друзі за спільне) — витрата за 3 дні до повернення (до 15 разів більша), яку ще не покрито
 * повністю; першою — та сама сума (купила для когось), далі — найближча до повернення. Якщо за витрату хтось
 * уже скинувся протягом останніх 3 годин (кілька друзів за один рахунок), межа «до 15 разів» для неї не діє.
 */
async function guessRefundOf(sql: postgres.Sql, r: { date: string; time: string | null; amount: number; description: string; id?: string }) {
  const desc = r.description.toLowerCase();
  const notLater = sql`(t.occurred_on < ${r.date}::date or (t.occurred_on = ${r.date}::date
    and (${r.time}::time is null or t.occurred_time is null or t.occurred_time <= ${r.time}::time)))`;
  const merchant = desc.replace(/^(скасування\.|повернення коштів,?)\s*/, "").trim();
  if (merchant && merchant !== desc) {
    const [m] = await sql<{ id: string; category_id: string | null }[]>`
      select t.id, t.category_id from fin_transactions t
      where t.kind = 'expense' and lower(t.description) like ${"%" + merchant + "%"}
        and t.occurred_on >= ${r.date}::date - 14 and ${notLater} and t.amount >= ${r.amount}
        and coalesce((select sum(x.amount) from fin_transactions x where x.refund_of = t.id and x.id is distinct from ${r.id ?? null}::uuid), 0) + ${r.amount} <= t.amount
      order by (t.amount = ${r.amount}) desc, t.occurred_on desc, t.occurred_time desc nulls last limit 1`;
    return m ?? null;
  }
  if (!/^в[іi]д: /.test(desc)) return null;
  // За цю витрату щойно (до 3 годин тому) вже скидався хтось інший — тоді вона може бути й більшою за 15 переказів.
  const at = sql`(${r.date}::date + coalesce(${r.time}::time, '23:59'::time))`;
  const burst = sql`exists (select 1 from fin_transactions x where x.refund_of = t.id and x.kind = 'refund'
    and x.id is distinct from ${r.id ?? null}::uuid
    and x.occurred_on + coalesce(x.occurred_time, '12:00'::time) between ${at} - interval '3 hours' and ${at})`;
  const [m] = await sql<{ id: string; category_id: string | null }[]>`
    select t.id, t.category_id from fin_transactions t
    where t.kind = 'expense' and t.occurred_on >= ${r.date}::date - 3 and ${notLater}
      and t.amount >= ${r.amount} and t.category_id is not null
      and (t.amount <= ${r.amount * 15} or ${burst})
      and coalesce((select sum(x.amount) from fin_transactions x where x.refund_of = t.id and x.id is distinct from ${r.id ?? null}::uuid), 0) + ${r.amount} <= t.amount
    order by (t.amount = ${r.amount}) desc,
      t.occurred_on desc, t.occurred_time desc nulls last
    limit 1`;
  return m ?? null;
}

/** Прив'язати до витрат ті повернення, що ще без витрати (для вже імпортованих). Усі — «перевірити». */
export async function suggestRefundLinks(opts: { redo?: boolean } = {}): Promise<{ linked: number }> {
  const sql = db();
  const rows = await sql<{ id: string; date: string; time: string | null; amount: number; description: string }[]>`
    select id, occurred_on::text as date, to_char(occurred_time, 'HH24:MI') as time, amount::int as amount, description
    from fin_transactions
    where kind = 'refund' and (refund_of is null ${opts.redo ? sql`or needs_review` : sql``})
    order by occurred_on, occurred_time nulls first`;
  let linked = 0;
  for (const r of rows) {
    if (opts.redo) await sql`update fin_transactions set refund_of = null where id = ${r.id} and needs_review`;
    const guess = await guessRefundOf(sql, r);
    if (!guess) continue;
    await sql`update fin_transactions set refund_of = ${guess.id}, category_id = coalesce(${guess.category_id}, category_id),
      needs_review = true, updated_at = now() where id = ${r.id}`;
    linked++;
  }
  return { linked };
}

/** Витрати, до яких можна прив'язати повернення: за 30 днів до нього, найближчі першими. */
export type RefundTarget = { id: string; label: string; linked: boolean };

/**
 * Витрати, до яких можна прив'язати повернення: до 120 днів перед ним (з пошуком — до року),
 * пошук за описом, категорією чи сумою (ціла частина гривень), за бажанням — лише не менші за повернення.
 * Уже прив'язана витрата — першою.
 */
export async function refundTargets(refundId: string, opts: { q?: string; atLeast?: boolean } = {}): Promise<RefundTarget[]> {
  const sql = db();
  const q = (opts.q ?? "").trim().toLowerCase();
  const num = /^\d+([.,]\d+)?$/.test(q) ? Math.floor(Number(q.replace(",", "."))) : null;
  const like = `%${q}%`;
  const rows = await sql<{ id: string; occurred_on: string; amount: number; description: string; category: string | null; linked: boolean }[]>`
    select e.id, e.occurred_on::text as occurred_on, e.amount::int as amount, e.description,
      case when p.name is null then c.name else p.name || ' / ' || c.name end as category,
      (e.id is not distinct from r.refund_of) as linked
    from fin_transactions r
    join fin_transactions e on e.kind = 'expense'
    left join fin_categories c on c.id = e.category_id
    left join fin_categories p on p.id = c.parent_id
    where r.id = ${refundId}
      and (e.id is not distinct from r.refund_of or (
        e.occurred_on between r.occurred_on - ${q ? 366 : 120}::int and r.occurred_on
        and (e.occurred_on < r.occurred_on or r.occurred_time is null or e.occurred_time is null or e.occurred_time <= r.occurred_time)
        and (${!opts.atLeast}::boolean or e.amount >= r.amount)
        and (${q === ""}::boolean or lower(e.description) like ${like} or lower(coalesce(c.name, '')) like ${like}
             or lower(coalesce(p.name, '')) like ${like} or e.amount / 100 = ${num ?? -1}::int)
      ))
    order by (e.id is not distinct from r.refund_of) desc, e.occurred_on desc, e.occurred_time desc nulls last
    limit 40`;
  return rows.map((x) => {
    const [, mm, dd] = x.occurred_on.split("-");
    const parts = [`${dd}.${mm}`, x.description || "без опису", `${(x.amount / 100).toFixed(2)} ₴`];
    return { id: x.id, linked: x.linked, label: parts.join(" · ") + (x.category ? ` · ${x.category}` : "") };
  });
}

export async function updateTransaction(id: string, patch: FinTxPatch): Promise<FinTransaction | null> {
  const sql = db();
  const row = await txRow(sql, patch);
  if (Object.keys(row).length) await sql`update fin_transactions set ${sql(row)}, updated_at = now() where id = ${id}`;
  // Мітка витрати переходить і на прив'язані до неї повернення.
  if ("tag_id" in row) await sql`update fin_transactions set tag_id = ${row.tag_id as string | null} where refund_of = ${id}`;
  return getTransaction(id);
}

export async function deleteTransaction(id: string): Promise<void> {
  await db()`delete from fin_transactions where id = ${id}`;
}

/** Поставити категорію; rule — шаблон, за яким наступні такі операції розкладуться самі. */
export async function categorize(id: string, category: string, rule?: string | null): Promise<FinTransaction | null> {
  const tx = await getTransaction(id);
  if (!tx) return null;
  const cat = await resolveCategory(category, kindOfTx(tx.kind));
  const sql = db();
  await sql`update fin_transactions set category_id = ${cat.id}, needs_review = false, updated_at = now() where id = ${id}`;
  if (rule && rule.trim().length > 1) {
    await saveRule({ pattern: rule.trim().toLowerCase(), category: cat.id, kind: null });
    await applyRules();
  }
  return getTransaction(id);
}

/** Шаблон правила з опису банку: без цифр, зайвих пробілів і хвостів на кшталт «*1234». */
export function rulePatternFrom(description: string): string {
  return description
    .toLowerCase()
    .replace(/[*#№]\s*\d+/g, "")
    .replace(/\d{3,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ───────────── Регулярні платежі

const recColumns = (sql: postgres.Sql) => sql`
  r.id, r.title, r.amount::int as amount, r.category_id,
  case when p.id is null then c.name else p.name || ' / ' || c.name end as category,
  r.every_months, r.next_date, r.installments_left, r.match, r.note, r.active`;

const recFrom = (sql: postgres.Sql) => sql`
  fin_recurring r
  left join fin_categories c on c.id = r.category_id
  left join fin_categories p on p.id = c.parent_id`;

export async function listRecurring(): Promise<FinRecurring[]> {
  const sql = db();
  return sql<FinRecurring[]>`select ${recColumns(sql)} from ${recFrom(sql)} order by r.active desc, r.next_date, lower(r.title)`;
}

export async function getRecurring(id: string): Promise<FinRecurring | null> {
  const sql = db();
  const [row] = await sql<FinRecurring[]>`select ${recColumns(sql)} from ${recFrom(sql)} where r.id = ${id}`;
  return row ?? null;
}

async function recurringRow(input: FinRecurringPatch) {
  const { category, ...rest } = input;
  const row: Record<string, unknown> = { ...rest };
  if (category !== undefined) row.category_id = category ? (await resolveCategory(category, "expense")).id : null;
  return row;
}

export async function createRecurring(input: FinRecurringInput): Promise<FinRecurring> {
  const sql = db();
  const [{ id }] = await sql<{ id: string }[]>`insert into fin_recurring ${sql(await recurringRow(input))} returning id`;
  return (await getRecurring(id))!;
}

export async function updateRecurring(id: string, patch: FinRecurringPatch): Promise<FinRecurring | null> {
  const sql = db();
  const row = await recurringRow(patch);
  if (Object.keys(row).length) await sql`update fin_recurring set ${sql(row)}, updated_at = now() where id = ${id}`;
  return getRecurring(id);
}

export async function deleteRecurring(id: string): Promise<void> {
  await db()`delete from fin_recurring where id = ${id}`;
}

/**
 * Платіж сплачено: період записується в сплачені (з операцією, якщо є), наступна дата зсувається,
 * розстрочка зменшується (на 0 — платіж вимикається).
 */
async function advanceRecurring(sql: postgres.Sql, id: string, txId?: string | null) {
  const [r] = await sql<{ next_date: string; every_months: number; installments_left: number | null }[]>`
    select next_date, every_months, installments_left from fin_recurring where id = ${id}`;
  if (!r) return;
  await sql`insert into fin_recurring_paid (recurring_id, due_date, tx_id) values (${id}, ${r.next_date}, ${txId ?? null})`;
  const left = r.installments_left === null ? null : Math.max(0, r.installments_left - 1);
  await sql`update fin_recurring set
    next_date = ${addMonths(r.next_date, r.every_months)}, installments_left = ${left},
    active = ${left === null || left > 0}, updated_at = now()
    where id = ${id}`;
}

/** Позначити сплаченим (вручну); txId — операція, якою сплачено. */
export async function markRecurringPaid(id: string, txId?: string): Promise<FinRecurring | null> {
  const sql = db();
  if (txId) await sql`update fin_transactions set recurring_id = ${id} where id = ${txId}`;
  await advanceRecurring(sql, id, txId);
  return getRecurring(id);
}

/** Скасувати останню позначку «сплачено»: дата повертається на той період, операція відв'язується. */
export async function undoRecurringPaid(id: string): Promise<FinRecurring | null> {
  const sql = db();
  const [last] = await sql<{ id: string; due_date: string; tx_id: string | null }[]>`
    select id, due_date::text as due_date, tx_id from fin_recurring_paid where recurring_id = ${id}
    order by due_date desc, created_at desc limit 1`;
  if (!last) return getRecurring(id);
  await sql.begin(async (tx) => {
    await tx`update fin_recurring set next_date = ${last.due_date},
      installments_left = case when installments_left is null then null else installments_left + 1 end,
      active = true, updated_at = now() where id = ${id}`;
    if (last.tx_id) await tx`update fin_transactions set recurring_id = null where id = ${last.tx_id}`;
    await tx`delete from fin_recurring_paid where id = ${last.id}`;
  });
  return getRecurring(id);
}

/** Нова витрата схожа на регулярний платіж (текст match в описі, дата поруч) — прив'язати й зсунути дату. */
async function linkRecurring(sql: postgres.Sql, txId: string): Promise<boolean> {
  const [tx] = await sql<{ description: string; occurred_on: string }[]>`
    select description, occurred_on from fin_transactions where id = ${txId}`;
  if (!tx?.description) return false;
  const [r] = await sql<{ id: string }[]>`
    select id from fin_recurring
    where active and match is not null and position(match in lower(${tx.description})) > 0
      and next_date between ${addDays(tx.occurred_on, -12)} and ${addDays(tx.occurred_on, 12)}
    order by abs(next_date - ${tx.occurred_on}::date) limit 1`;
  if (!r) return false;
  await sql`update fin_transactions set recurring_id = ${r.id} where id = ${txId}`;
  await advanceRecurring(sql, r.id, txId);
  return true;
}

// ───────────── «Заплановано»: разові майбутні витрати

const planColumns = (sql: postgres.Sql) => sql`
  l.id, l.title, l.amount::int as amount, to_char(l.month, 'YYYY-MM') as month, l.due_date::text as due_date, l.category_id,
  case when p.id is null then c.name else p.name || ' / ' || c.name end as category,
  l.match, l.note, l.paid, l.tx_id`;

const planFrom = (sql: postgres.Sql) => sql`
  fin_planned l
  left join fin_categories c on c.id = l.category_id
  left join fin_categories p on p.id = c.parent_id`;

export async function listPlanned(month?: string): Promise<FinPlanned[]> {
  const sql = db();
  return sql<FinPlanned[]>`
    select ${planColumns(sql)} from ${planFrom(sql)}
    ${month ? sql`where l.month = ${`${month}-01`}` : sql``}
    order by l.month, l.paid, l.due_date nulls last, lower(l.title)`;
}

export async function getPlanned(id: string): Promise<FinPlanned | null> {
  const sql = db();
  const [row] = await sql<FinPlanned[]>`select ${planColumns(sql)} from ${planFrom(sql)} where l.id = ${id}`;
  return row ?? null;
}

async function plannedRow(input: FinPlannedPatch) {
  const { category, month, ...rest } = input;
  const row: Record<string, unknown> = { ...rest };
  if (category !== undefined) row.category_id = category ? (await resolveCategory(category, "expense")).id : null;
  // Місяць — із дати, якщо її задано; інакше — як передали.
  const m = input.due_date ? input.due_date.slice(0, 7) : month;
  if (m) row.month = `${m}-01`;
  return row;
}

export async function createPlanned(input: FinPlannedInput): Promise<FinPlanned> {
  const sql = db();
  const [{ id }] = await sql<{ id: string }[]>`insert into fin_planned ${sql(await plannedRow(input))} returning id`;
  return (await getPlanned(id))!;
}

export async function updatePlanned(id: string, patch: FinPlannedPatch): Promise<FinPlanned | null> {
  const sql = db();
  const row = await plannedRow(patch);
  if (patch.paid === false) row.tx_id = null;
  if (Object.keys(row).length) await sql`update fin_planned set ${sql(row)}, updated_at = now() where id = ${id}`;
  return getPlanned(id);
}

export async function deletePlanned(id: string): Promise<void> {
  await db()`delete from fin_planned where id = ${id}`;
}

/** Позначити сплаченим (txId — операція, якою сплачено) або повернути в заплановане (paid = false). */
export async function markPlannedPaid(id: string, paid = true, txId?: string): Promise<FinPlanned | null> {
  await db()`update fin_planned set paid = ${paid}, tx_id = ${paid ? (txId ?? null) : null}, updated_at = now() where id = ${id}`;
  return getPlanned(id);
}

/** Нова витрата схожа на запланований пункт (текст match в описі, той самий місяць або дата поруч) — позначити сплаченим. */
async function linkPlanned(sql: postgres.Sql, txId: string) {
  const [tx] = await sql<{ description: string; occurred_on: string }[]>`
    select description, occurred_on from fin_transactions where id = ${txId}`;
  if (!tx?.description) return;
  const month = `${tx.occurred_on.slice(0, 7)}-01`;
  const [l] = await sql<{ id: string }[]>`
    select id from fin_planned
    where not paid and match is not null and position(match in lower(${tx.description})) > 0
      and (month = ${month} or due_date between ${addDays(tx.occurred_on, -12)} and ${addDays(tx.occurred_on, 12)})
    order by abs(coalesce(due_date, month) - ${tx.occurred_on}::date) limit 1`;
  if (l) await sql`update fin_planned set paid = true, tx_id = ${txId}, updated_at = now() where id = ${l.id}`;
}

/** Що заплановано на місяць (див. getPlans). */
export async function getPlan(month: string, today: string): Promise<FinPlan> {
  return (await getPlans([month], today))[0];
}

/**
 * Що заплановано на кожен із місяців (йдуть поспіль): разові пункти й регулярні платежі, що на нього
 * випадають (у поточному місяці — і прострочені). Сплачені регулярні — операції місяця з прив'язкою.
 * Три запити на всі місяці разом — огляд і так робить багато запитів одночасно.
 */
export async function getPlans(months: string[], today: string): Promise<FinPlan[]> {
  const sql = db();
  const ranges = months.map((m) => ({ month: m, ...monthRange(m) }));
  const from = ranges[0].start;
  const to = ranges[ranges.length - 1].end;
  const [planned, recurring, paidRec] = await Promise.all([
    sql<FinPlanned[]>`
      select ${planColumns(sql)} from ${planFrom(sql)}
      where l.month >= ${from} and l.month < ${to}
      order by l.due_date nulls last, lower(l.title)`,
    listRecurring(),
    // Сплачені періоди; last — найсвіжіший сплачений цього платежу (лише його можна скасувати).
    sql<{ id: string; title: string; amount: number; date: string; category: string | null; last: boolean }[]>`
      select x.recurring_id as id, rc.title, coalesce(t.amount, rc.amount)::int as amount, x.due_date::text as date,
        case when p.id is null then c.name else p.name || ' / ' || c.name end as category,
        x.id = (select y.id from fin_recurring_paid y where y.recurring_id = x.recurring_id
                order by y.due_date desc, y.created_at desc limit 1) as last
      from fin_recurring_paid x
      join fin_recurring rc on rc.id = x.recurring_id
      left join fin_transactions t on t.id = x.tx_id
      left join fin_categories c on c.id = rc.category_id
      left join fin_categories p on p.id = c.parent_id
      where x.due_date >= ${from} and x.due_date < ${to}`,
  ]);
  return ranges.map((r) => {
    const isCurrent = today >= r.start && today < r.end;
    const items: FinPlanItem[] = planned
      .filter((l) => l.month === r.month)
      .map((l) => ({
        source: "planned",
        id: l.id,
        title: l.title,
        amount: l.amount,
        date: l.due_date,
        category: l.category,
        paid: l.paid,
        overdue: !l.paid && Boolean(l.due_date && l.due_date < today),
        toggle: true,
      }));
    for (const rc of recurring.filter((x) => x.active)) {
      let left = rc.installments_left;
      for (let k = 0; left === null || left > 0; k++) {
        const d = addMonths(rc.next_date, rc.every_months * k);
        if (d >= r.end) break;
        if (d >= r.start || isCurrent) {
          // Сплаченим можна позначити лише найближчий період (k = 0) — інші зсуваються за ним.
          items.push({ source: "recurring", id: rc.id, title: rc.title, amount: rc.amount, date: d, category: rc.category, paid: false, overdue: d < today, toggle: k === 0 });
        }
        if (left !== null) left--;
      }
    }
    for (const x of paidRec.filter((x) => x.date >= r.start && x.date < r.end)) {
      items.push({ source: "recurring", id: x.id, title: x.title, amount: x.amount, date: x.date, category: x.category, paid: true, overdue: false, toggle: x.last });
    }
    items.sort((a, b) => Number(a.paid) - Number(b.paid) || (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.title.localeCompare(b.title));
    const total = (paid: boolean) => items.filter((x) => x.paid === paid).reduce((s, x) => s + x.amount, 0);
    return { month: r.month, items, left: total(false), paid: total(true) };
  });
}

// ───────────── Ліміти: групи категорій постійні (як мітки), сума — своя на кожен місяць

/** Назви категорій групи лімітів. */
const limitCategoryNames = (sql: postgres.Sql) => sql`
  coalesce((
    select array_agg(case when p.id is null then c.name else p.name || ' / ' || c.name end order by p.name nulls first, c.name)
    from fin_categories c left join fin_categories p on p.id = c.parent_id where c.id = any(lg.category_ids)
  ), '{}')`;

/** Витрати мінус повернення в категоріях групи (група категорій — разом із підкатегоріями) за місяць. */
const limitSpent = (sql: postgres.Sql, start: string, end: string, basis: FinBasis) => sql`
  coalesce((
    select sum(case when t.kind = 'refund' then -t.amount else t.amount end)
    from fin_transactions t
    left join fin_categories c on c.id = t.category_id
    left join fin_tags g on g.id = t.tag_id
    where t.kind in ('expense', 'refund')
      and (t.category_id = any(lg.category_ids) or c.parent_id = any(lg.category_ids))
      and ${txMonthDate(sql, basis)} >= ${start} and ${txMonthDate(sql, basis)} < ${end}
  ), 0)::int`;

/** Групи лімітів у місяці: сума (якщо задано), скільки витрачено, і минулий місяць — для підказок. Приховані — лише якщо мають суму. */
export async function listLimits(month: string, basis: FinBasis = "events"): Promise<FinLimit[]> {
  const sql = db();
  const r = monthRange(month);
  const p = monthRange(shiftMonth(month, -1));
  return sql<FinLimit[]>`
    select lg.id, lg.title, lg.category_ids, lg.hidden, ${limitCategoryNames(sql)} as categories,
      (select count(*)::int from fin_limit_amounts x where x.group_id = lg.id) as months,
      ${month} as month, a.amount::int as amount, pa.amount::int as prev_amount,
      ${limitSpent(sql, r.start, r.end, basis)} as spent,
      ${limitSpent(sql, p.start, p.end, basis)} as prev_spent
    from fin_limit_groups lg
    left join fin_limit_amounts a on a.group_id = lg.id and a.month = ${r.start}
    left join fin_limit_amounts pa on pa.group_id = lg.id and pa.month = ${p.start}
    where not lg.hidden or a.amount is not null
    order by a.amount is null, lg.sort, lg.title`;
}

export async function listLimitGroups(): Promise<FinLimitGroup[]> {
  const sql = db();
  return sql<FinLimitGroup[]>`
    select lg.id, lg.title, lg.category_ids, lg.hidden, ${limitCategoryNames(sql)} as categories,
      (select count(*)::int from fin_limit_amounts x where x.group_id = lg.id) as months
    from fin_limit_groups lg
    order by lg.hidden, lg.sort, lg.title`;
}

/** Група за id або назвою (без регістру). */
export async function resolveLimitGroup(ref: string): Promise<FinLimitGroup> {
  const all = await listLimitGroups();
  const g = all.find((x) => x.id === ref) ?? all.find((x) => x.title.toLowerCase() === ref.trim().toLowerCase());
  if (!g) throw new FinRefError(`Групу лімітів «${ref}» не знайдено. Є: ${all.map((x) => x.title).join(", ") || "жодної"}`);
  return g;
}

/**
 * Категорії групи — id без повторів. Категорія може бути лише в одній групі, інакше покупка порахувалася б двічі:
 * перевіряємо й перетин групи категорій з її підкатегоріями в іншій групі.
 */
async function limitCategoryIds(names: string[], exceptGroup?: string): Promise<string[]> {
  const ids = [...new Set(await Promise.all(names.map(async (n) => (await resolveCategory(n, "expense")).id)))];
  const [cats, groups] = await Promise.all([listCategories(), listLimitGroups()]);
  const parent = new Map(cats.map((c) => [c.id, c.parent_id]));
  const name = new Map(cats.map((c) => [c.id, c.path]));
  const overlaps = (x: string, y: string) => x === y || parent.get(x) === y || parent.get(y) === x;
  for (const g of groups) {
    if (g.id === exceptGroup) continue;
    for (const id of ids) {
      const other = g.category_ids.find((o) => overlaps(id, o));
      if (other) throw new FinRefError(`«${name.get(other)}» уже в групі «${g.title}» — категорія може бути лише в одній групі`);
    }
  }
  return ids;
}

export async function createLimitGroup(input: FinLimitGroupInput): Promise<FinLimitGroup> {
  const sql = db();
  const ids = await limitCategoryIds(input.categories);
  const [dup] = await sql`select 1 from fin_limit_groups where lower(title) = lower(${input.title})`;
  if (dup) throw new FinRefError(`Група «${input.title}» уже є`);
  const [{ id }] = await sql<{ id: string }[]>`
    insert into fin_limit_groups (title, category_ids, sort)
    values (${input.title}, ${ids}::uuid[], (select coalesce(max(sort), 0) + 1 from fin_limit_groups))
    returning id`;
  return (await listLimitGroups()).find((g) => g.id === id)!;
}

export async function updateLimitGroup(ref: string, patch: FinLimitGroupPatch): Promise<FinLimitGroup> {
  const sql = db();
  const g = await resolveLimitGroup(ref);
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined && patch.title !== g.title) {
    const [dup] = await sql`select 1 from fin_limit_groups where lower(title) = lower(${patch.title}) and id <> ${g.id}`;
    if (dup) throw new FinRefError(`Група «${patch.title}» уже є`);
    row.title = patch.title;
  }
  if (patch.categories !== undefined) row.category_ids = await limitCategoryIds(patch.categories, g.id);
  if (patch.hidden !== undefined) row.hidden = patch.hidden;
  if (Object.keys(row).length) await sql`update fin_limit_groups set ${sql(row)}, updated_at = now() where id = ${g.id}`;
  return (await listLimitGroups()).find((x) => x.id === g.id)!;
}

/** Видалити групу разом із сумами всіх місяців. */
export async function deleteLimitGroup(ref: string): Promise<{ deleted: string }> {
  const g = await resolveLimitGroup(ref);
  await db()`delete from fin_limit_groups where id = ${g.id}`;
  return { deleted: g.title };
}

/** Сума групи на місяць; null — прибрати ліміт цього місяця. Інші місяці не змінюються. */
export async function setLimitAmount(ref: string, month: string, amount: number | null): Promise<FinLimit> {
  const sql = db();
  const g = await resolveLimitGroup(ref);
  const start = monthRange(month).start;
  if (amount === null) await sql`delete from fin_limit_amounts where group_id = ${g.id} and month = ${start}`;
  else
    await sql`
      insert into fin_limit_amounts (group_id, month, amount) values (${g.id}, ${start}, ${amount})
      on conflict (group_id, month) do update set amount = excluded.amount`;
  const l = (await listLimits(month)).find((x) => x.id === g.id);
  return l ?? { ...g, month, amount, spent: 0, prev_amount: null, prev_spent: 0 };
}

/** Операції місяця в категоріях групи — з чого склалося «витрачено». */
export async function limitTransactions(ref: string, month: string, basis: FinBasis = "events"): Promise<FinTransaction[]> {
  const sql = db();
  const g = await resolveLimitGroup(ref);
  const r = monthRange(month);
  return sql<FinTransaction[]>`
    select ${txColumns(sql)} from ${txFrom(sql)}
    where t.kind in ('expense', 'refund')
      and (t.category_id = any(${g.category_ids}::uuid[]) or c.parent_id = any(${g.category_ids}::uuid[]))
      and ${txMonthDate(sql, basis)} >= ${r.start} and ${txMonthDate(sql, basis)} < ${r.end}
    order by t.occurred_on desc, t.occurred_time desc nulls last`;
}

// ───────────── Огляд місяця

export type FinGroupSummary = {
  id: string | null;
  name: string;
  total: number;
  prev: number;
  subs: { id: string; name: string; total: number }[];
};

export type FinMonthSummary = {
  month: string;
  spent: number;
  income: number;
  income_partner: number;
  prev_spent: number;
  groups: FinGroupSummary[];
  pace: {
    /** Днів, що минули (у поточному) або всього (у минулому). */
    elapsed: number;
    days: number;
    avg_per_day: number | null;
    /** Можна на день до кінця місяця (лише поточний місяць і якщо є дохід). */
    can_per_day: number | null;
    days_left: number | null;
  };
  /** Ще мають піти цього місяця регулярні платежі. */
  recurring_due: number;
  upcoming: (FinRecurring & { overdue: boolean })[];
  uncategorized: number;
  needs_review: number;
};

export async function getMonthSummary(month: string, today: string, basis: FinBasis = "events"): Promise<FinMonthSummary> {
  const sql = db();
  const cur = monthRange(month);
  const prev = monthRange(shiftMonth(month, -1));

  // Витрати за категоріями: повернення (refund) віднімаються від своєї категорії.
  const spentBy = (r: { start: string; end: string }) => sql<{ category_id: string | null; refund_only: boolean; total: string }[]>`
    select t.category_id, bool_and(t.kind = 'refund') and t.category_id is null as refund_only,
      sum(case when t.kind = 'refund' then -t.amount else t.amount end)::text as total
    from fin_transactions t left join fin_tags g on g.id = t.tag_id
    where ${txMonthDate(sql, basis)} >= ${r.start} and ${txMonthDate(sql, basis)} < ${r.end} and t.kind in ('expense', 'refund')
    group by t.category_id, (t.kind = 'refund' and t.category_id is null)`;
  const [totals, rows, prevRows, cats, recurring, [counts]] = await Promise.all([
    sql<{ kind: string; partner: boolean; total: string }[]>`
      select t.kind, t.from_partner as partner, sum(t.amount)::text as total
      from fin_transactions t left join fin_tags g on g.id = t.tag_id
      where ${txMonthDate(sql, basis)} >= ${cur.start} and ${txMonthDate(sql, basis)} < ${cur.end} and t.kind in ('expense', 'refund', 'income')
      group by 1, 2`,
    spentBy(cur),
    spentBy(prev),
    listCategories(),
    listRecurring(),
    sql<{ uncategorized: number; needs_review: number }[]>`
      select count(*) filter (where category_id is null and kind in ('expense', 'income'))::int as uncategorized,
        count(*) filter (where needs_review)::int as needs_review
      from fin_transactions`,
  ]);

  const sum = (kind: string, partner?: boolean) =>
    totals.filter((t) => t.kind === kind && (partner === undefined || t.partner === partner)).reduce((s, t) => s + Number(t.total), 0);
  const spent = sum("expense") - sum("refund");
  const income = sum("income");

  // Групи: підкатегорії згортаються в батьківську; без категорії — «Нерозібране»,
  // повернення без категорії (друзі за спільне) — окремим рядком «Повернення» з мінусом.
  const byId = new Map(cats.map((c) => [c.id, c]));
  const groups = new Map<string, FinGroupSummary>();
  const keyOf = (r: { category_id: string | null; refund_only: boolean }) => {
    const cat = r.category_id ? byId.get(r.category_id) : undefined;
    return { cat, key: cat ? (cat.parent_id ?? cat.id) : r.refund_only ? "refund" : "none" };
  };
  for (const r of rows) {
    const { cat, key } = keyOf(r);
    if (!groups.has(key)) {
      const g = byId.get(key);
      groups.set(key, { id: g ? key : null, name: g?.name ?? (key === "refund" ? "Повернення" : "Нерозібране"), total: 0, prev: 0, subs: [] });
    }
    const g = groups.get(key)!;
    g.total += Number(r.total);
    if (cat?.parent_id) {
      const sub = g.subs.find((s) => s.id === cat.id);
      if (sub) sub.total += Number(r.total);
      else g.subs.push({ id: cat.id, name: cat.name, total: Number(r.total) });
    }
  }
  for (const r of prevRows) {
    const g = groups.get(keyOf(r).key);
    if (g) g.prev += Number(r.total);
  }
  const prevSpent = prevRows.reduce((s, r) => s + Number(r.total), 0);

  // Темп.
  const isCurrent = today >= cur.start && today < cur.end;
  const isPast = today >= cur.end;
  const elapsed = isCurrent ? daysBetween(cur.start, today) + 1 : isPast ? cur.days : 0;
  const daysLeft = isCurrent ? cur.days - elapsed + 1 : null;
  const active = recurring.filter((r) => r.active);
  const recurringDue = isCurrent || !isPast ? active.filter((r) => r.next_date < cur.end).reduce((s, r) => s + r.amount, 0) : 0;
  const canPerDay =
    isCurrent && income > 0 && daysLeft ? Math.max(0, Math.floor((income - spent - recurringDue) / daysLeft)) : null;

  const horizon = addDays(today, 45);
  return {
    month,
    spent,
    income,
    income_partner: sum("income", true),
    prev_spent: prevSpent,
    groups: [...groups.values()]
      .map((g) => ({ ...g, subs: g.subs.sort((a, b) => b.total - a.total) }))
      .sort((a, b) => (a.id === null ? 1 : b.id === null ? -1 : b.total - a.total))
      .sort((a, b) => Number(a.name === "Повернення") - Number(b.name === "Повернення")),
    pace: {
      elapsed,
      days: cur.days,
      avg_per_day: elapsed ? Math.round(spent / elapsed) : null,
      can_per_day: canPerDay,
      days_left: daysLeft,
    },
    recurring_due: recurringDue,
    upcoming: active.filter((r) => r.next_date <= horizon).map((r) => ({ ...r, overdue: r.next_date < today })),
    uncategorized: counts.uncategorized,
    needs_review: counts.needs_review,
  };
}

// ───────────── Мітки (поїздка, ремонт, свято): одна на операцію, поверх категорій

const tagColumns = (sql: postgres.Sql) => sql`
  g.id, g.name, g.start_date::text as start_date, g.end_date::text as end_date,
  coalesce(sum(case t.kind when 'expense' then t.amount when 'refund' then -t.amount else 0 end), 0)::int as spent,
  count(t.id)::int as count,
  min(t.occurred_on)::text as first_date, max(t.occurred_on)::text as last_date`;

export async function listTags(): Promise<FinTag[]> {
  const sql = db();
  return sql<FinTag[]>`
    select ${tagColumns(sql)} from fin_tags g left join fin_transactions t on t.tag_id = g.id
    group by g.id order by coalesce(g.start_date, max(t.occurred_on), g.created_at::date) desc nulls last, g.name`;
}

export async function getTag(id: string): Promise<FinTag | null> {
  const sql = db();
  const [row] = await sql<FinTag[]>`
    select ${tagColumns(sql)} from fin_tags g left join fin_transactions t on t.tag_id = g.id
    where g.id = ${id} group by g.id`;
  return row ?? null;
}

/** Мітка за id або назвою (без регістру); немає — створюється. */
export async function resolveTag(ref: string): Promise<{ id: string; name: string }> {
  const sql = db();
  const name = ref.trim();
  const [found] = await sql<{ id: string; name: string }[]>`
    select id, name from fin_tags where id::text = ${name} or lower(name) = lower(${name}) limit 1`;
  if (found) return found;
  const [created] = await sql<{ id: string; name: string }[]>`
    insert into fin_tags (name) values (${name})
    on conflict (lower(name)) do update set name = fin_tags.name returning id, name`;
  return created;
}

export async function createTag(input: FinTagInput): Promise<FinTag> {
  const sql = db();
  const tag = await resolveTag(input.name);
  if (input.start_date !== undefined || input.end_date !== undefined) {
    await sql`update fin_tags set start_date = ${input.start_date ?? null}, end_date = ${input.end_date ?? null} where id = ${tag.id}`;
  }
  return (await getTag(tag.id))!;
}

/** Змінити назву чи дати. Назва іншої мітки — мітки зливаються (операції переходять). */
export async function updateTag(id: string, patch: FinTagPatch): Promise<FinTag | null> {
  const sql = db();
  let target = id;
  if (patch.name) {
    const [other] = await sql<{ id: string }[]>`select id from fin_tags where lower(name) = lower(${patch.name}) and id <> ${id}`;
    if (other) {
      await sql`update fin_transactions set tag_id = ${other.id} where tag_id = ${id}`;
      await sql`delete from fin_tags where id = ${id}`;
      target = other.id;
    } else {
      await sql`update fin_tags set name = ${patch.name} where id = ${id}`;
    }
  }
  if (patch.start_date !== undefined) await sql`update fin_tags set start_date = ${patch.start_date} where id = ${target}`;
  if (patch.end_date !== undefined) await sql`update fin_tags set end_date = ${patch.end_date} where id = ${target}`;
  return getTag(target);
}

/** Видалити мітку; операції лишаються, лише без мітки. */
export async function deleteTag(id: string): Promise<void> {
  await db()`delete from fin_tags where id = ${id}`;
}

/** Витрати й повернення за дні мітки, ще без жодної мітки, — ті, що пропонуємо позначити. */
export async function tagCandidates(id: string): Promise<FinTransaction[]> {
  const sql = db();
  const [tag] = await sql<{ start_date: string | null; end_date: string | null }[]>`
    select start_date::text as start_date, end_date::text as end_date from fin_tags where id = ${id}`;
  if (!tag?.start_date) return [];
  return sql<FinTransaction[]>`
    select ${txColumns(sql)} from ${txFrom(sql)}
    where t.tag_id is null and t.kind in ('expense', 'refund')
      and t.occurred_on between ${tag.start_date} and ${tag.end_date ?? tag.start_date}
    order by t.occurred_on desc, t.occurred_time desc nulls last`;
}

/** Позначити міткою: перелічені операції або (без ids) усі кандидати за її дні. */
export async function tagTransactions(id: string, ids?: string[]): Promise<{ tagged: number }> {
  const sql = db();
  const list = ids ?? (await tagCandidates(id)).map((t) => t.id);
  if (!list.length) return { tagged: 0 };
  const rows = await sql`
    update fin_transactions set tag_id = ${id}, updated_at = now()
    where id in ${sql(list)} or (refund_of in ${sql(list)} and tag_id is null) returning id`;
  return { tagged: rows.length };
}

/** Мітка по категоріях: скільки на що (повернення віднімаються). */
export async function tagBreakdown(id: string): Promise<{ category: string; total: number }[]> {
  const sql = db();
  return sql<{ category: string; total: number }[]>`
    select coalesce(case when p.id is null then c.name else p.name || ' / ' || c.name end, 'Нерозібране') as category,
      sum(case t.kind when 'expense' then t.amount when 'refund' then -t.amount else 0 end)::int as total
    from ${txFrom(sql)}
    where t.tag_id = ${id} and t.kind in ('expense', 'refund')
    group by 1 having sum(case t.kind when 'expense' then t.amount else -t.amount end) <> 0
    order by 2 desc`;
}

// ───────────── Інвестиції: вкладення й повернення — перекази «між своїми», купони — дохід

/** Купон чи відсотки: дохід у категорії «Відсотки й купони» (або в її підкатегорії). */
const isCoupon = (sql: postgres.Sql) => sql`(lower(c.name) = 'відсотки й купони' or lower(p.name) = 'відсотки й купони')`;

/** За описом банку: погашення облігацій — out, купівля — in. */
export function guessInvest(description: string): "in" | "out" | null {
  const d = description.toLowerCase();
  if (/погашення.{0,20}(цп|облігац|овдп)/.test(d)) return "out";
  if (/(купівл|придбанн).{0,20}(цп|облігац|овдп)/.test(d)) return "in";
  return null;
}

const ISIN = /\bUA4\d{9}\b/;
/** Код облігації (ISIN, «UA4000237416») з опису банку. */
export function isinOf(description: string): string | null {
  return ISIN.exec(description)?.[0] ?? null;
}

async function findInvestment(sql: postgres.Sql, isin: string, create: boolean): Promise<string | null> {
  const [found] = await sql<{ id: string }[]>`select id from fin_investments where isin = ${isin}`;
  if (found || !create) return found?.id ?? null;
  const [made] = await sql<{ id: string }[]>`
    insert into fin_investments (name, isin) values (${"ОВДП " + isin}, ${isin})
    on conflict (isin) where isin is not null do update set name = fin_investments.name returning id`;
  return made.id;
}

export type FinInvestment = {
  id: string;
  name: string;
  isin: string | null;
  note: string | null;
  /** Копійки: вкладено, повернулося, купони. */
  invested: number;
  returned: number;
  income: number;
  /** Є погашення чи продаж — позиція закрита. */
  closed: boolean;
  first_date: string | null;
  last_date: string | null;
};

/** Позиції з підсумками; відкриті — першими. */
export async function listInvestments(): Promise<FinInvestment[]> {
  const sql = db();
  return sql<FinInvestment[]>`
    select v.id, v.name, v.isin, v.note,
      coalesce(sum(t.amount) filter (where t.invest = 'in'), 0)::int as invested,
      coalesce(sum(t.amount) filter (where t.invest = 'out'), 0)::int as returned,
      coalesce(sum(t.amount) filter (where t.kind = 'income'), 0)::int as income,
      bool_or(t.invest = 'out') is true as closed,
      min(t.occurred_on)::text as first_date, max(t.occurred_on)::text as last_date
    from fin_investments v left join fin_transactions t on t.investment_id = v.id
    group by v.id
    order by (bool_or(t.invest = 'out') is true), min(t.occurred_on) desc nulls first, v.name`;
}

export async function createInvestment(input: { name: string; isin?: string | null; note?: string | null }): Promise<FinInvestment> {
  const sql = db();
  const [row] = await sql<{ id: string }[]>`
    insert into fin_investments (name, isin, note) values (${input.name}, ${input.isin ?? null}, ${input.note ?? null}) returning id`;
  return (await listInvestments()).find((v) => v.id === row.id)!;
}

export async function updateInvestment(id: string, patch: { name?: string; isin?: string | null; note?: string | null }): Promise<FinInvestment | null> {
  const sql = db();
  const row: Record<string, unknown> = {};
  for (const k of ["name", "isin", "note"] as const) if (patch[k] !== undefined) row[k] = patch[k];
  if (Object.keys(row).length) await sql`update fin_investments set ${sql(row)} where id = ${id}`;
  return (await listInvestments()).find((v) => v.id === id) ?? null;
}

/** Видалити позицію; операції лишаються (вкладення — без позиції). */
export async function deleteInvestment(id: string): Promise<void> {
  await db()`delete from fin_investments where id = ${id}`;
}

/** Прив'язати операції (купівлю, купони, погашення) до позиції; null — відв'язати. */
export async function linkInvestment(id: string | null, txIds: string[]): Promise<{ linked: number }> {
  if (!txIds.length) return { linked: 0 };
  const sql = db();
  const rows = await sql`update fin_transactions set investment_id = ${id}, updated_at = now() where id in ${sql(txIds)} returning id`;
  return { linked: rows.length };
}

export type FinInvestSummary = {
  /** Зараз вкладено: незакриті позиції плюс вкладення без позиції (мінус повернення без позиції), копійки. */
  current: number;
  /** Чистий результат закритих позицій: повернулося + купони − вкладено. */
  closed_profit: number;
  /** Купони й відсотки: усього і за місяць. */
  income: number;
  income_month: number;
  count: number;
};

export async function investSummary(month: string): Promise<FinInvestSummary> {
  const sql = db();
  const r = monthRange(month);
  const [row] = await sql<FinInvestSummary[]>`
    with pos as (
      select investment_id as id, bool_or(invest = 'out') is true as closed
      from fin_transactions where investment_id is not null group by investment_id
    )
    select
      greatest(coalesce(sum(case
        when t.invest = 'in' and (t.investment_id is null or not pos.closed) then t.amount
        when t.invest = 'out' and t.investment_id is null then -t.amount
        else 0 end), 0), 0)::int as current,
      coalesce(sum(case when pos.closed then case
        when t.invest = 'in' then -t.amount
        when t.invest = 'out' or t.kind = 'income' then t.amount
        else 0 end else 0 end), 0)::int as closed_profit,
      coalesce(sum(t.amount) filter (where t.kind = 'income' and ${isCoupon(sql)}), 0)::int as income,
      coalesce(sum(t.amount) filter (where t.kind = 'income' and ${isCoupon(sql)}
        and t.occurred_on >= ${r.start} and t.occurred_on < ${r.end}), 0)::int as income_month,
      count(*) filter (where t.invest is not null or (t.kind = 'income' and ${isCoupon(sql)}))::int as count
    from ${txFrom(sql)} left join pos on pos.id = t.investment_id`;
  return row;
}
