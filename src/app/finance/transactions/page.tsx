import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listAccounts, listCategories, listTransactions, rulePatternFrom, shiftMonth } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import { uah, uahInput } from "@/lib/money";
import { FIN_KINDS } from "@/lib/schemas";
import type { FinCategory, FinKind, FinTransaction } from "@/lib/types";
import { deleteTxAction, updateTxAction } from "../actions";
import { ActionForm, DeleteButton } from "../action-form";
import { AddTx, CategorySelect, KIND_LABELS, KindPicker, Shell } from "../ui";

// Усі операції: по днях, з пошуком і фільтрами. Торкнутися операції — змінити категорію, тип, нотатку.

export const metadata: Metadata = { title: "Операції" };

const MONTHS = ["січень", "лютий", "березень", "квітень", "травень", "червень", "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"];
const dayLabel = new Intl.DateTimeFormat("uk-UA", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });

type Params = Awaited<PageProps<"/finance/transactions">["searchParams"]>;
const one = (p: Params, key: string) => {
  const v = p[key];
  return (Array.isArray(v) ? v[0] : v) || undefined;
};

export default function TransactionsPage({ searchParams }: PageProps<"/finance/transactions">) {
  return (
    <Shell current="/finance/transactions">
      <Suspense fallback={<p className="fn-muted">Завантажую…</p>}>
        <Transactions searchParams={searchParams} />
      </Suspense>
    </Shell>
  );
}

async function Transactions({ searchParams }: { searchParams: PageProps<"/finance/transactions">["searchParams"] }) {
  await connection();
  const params = await searchParams;
  const today = todayKyiv();
  const q = one(params, "q");
  const uncategorized = one(params, "u") === "1";
  const review = one(params, "r") === "1";
  const categoryId = one(params, "c");
  const kindRaw = one(params, "k");
  const kind = FIN_KINDS.includes(kindRaw as FinKind) ? (kindRaw as FinKind) : undefined;
  // Пошук і «Нерозібране» — за весь час; інакше — по місяцях.
  const allTime = Boolean(q || uncategorized || review);
  const mRaw = one(params, "m");
  const month = mRaw && /^\d{4}-\d{2}$/.test(mRaw) ? mRaw : today.slice(0, 7);

  const [txs, categories, accounts] = await Promise.all([
    listTransactions({ month: allTime ? undefined : month, q, uncategorized, needsReview: review, categoryId, kind }),
    listCategories(),
    listAccounts(),
  ]);

  const byDay = new Map<string, FinTransaction[]>();
  for (const t of txs) byDay.set(t.occurred_on, [...(byDay.get(t.occurred_on) ?? []), t]);
  const category = categoryId ? categories.find((c) => c.id === categoryId) : undefined;
  const [y, m] = month.split("-").map(Number);
  const link = (extra: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries({ m: allTime ? undefined : month, c: categoryId, k: kind, ...extra })) if (v) sp.set(k, v);
    return `/finance/transactions${sp.size ? `?${sp}` : ""}`;
  };

  return (
    <>
      {allTime ? (
        <h1 className="fn-title">{uncategorized ? "Нерозібране" : review ? "Перевірити" : "Пошук"}</h1>
      ) : (
        <div className="fn-month">
          <Link href={link({ m: shiftMonth(month, -1) })} aria-label="Попередній місяць">‹</Link>
          <h1>{MONTHS[m - 1][0].toUpperCase() + MONTHS[m - 1].slice(1)}{y !== Number(today.slice(0, 4)) ? ` ${y}` : ""}</h1>
          <Link href={link({ m: shiftMonth(month, 1) })} aria-label="Наступний місяць" aria-disabled={month >= today.slice(0, 7) || undefined}>›</Link>
        </div>
      )}

      <form className="fn-filters" action="/finance/transactions">
        {!allTime && <input type="hidden" name="m" value={month} />}
        <input name="q" defaultValue={q} placeholder="Пошук: Сільпо, таксі…" type="search" />
      </form>
      <div className="fn-filters">
        <Link href={uncategorized ? "/finance/transactions" : "/finance/transactions?u=1"} className={`fn-chip${uncategorized ? " on" : ""}`}>Нерозібране</Link>
        {category && <Link href={link({ c: undefined })} className="fn-chip on">{category.path} ✕</Link>}
        {kind && <Link href={link({ k: undefined })} className="fn-chip on">{KIND_LABELS[kind]} ✕</Link>}
        {(q || review) && <Link href="/finance/transactions" className="fn-chip on">Скинути ✕</Link>}
      </div>

      {txs.length === 0 && (
        <p className="fn-empty" style={{ marginTop: 16 }}>
          {uncategorized ? "Усе розкладено по категоріях." : "Операцій не знайдено."}
        </p>
      )}

      {[...byDay.entries()].map(([day, list]) => {
        const net = list.reduce((s, t) => s + (t.kind === "expense" ? t.amount : t.kind === "refund" ? -t.amount : 0), 0);
        return (
          <section key={day}>
            <div className="fn-day">
              <span>{dayLabel.format(new Date(`${day}T00:00:00Z`))}</span>
              {net > 0 && <span>−{uah(net)}</span>}
            </div>
            <ul>
              {list.map((t) => (
                <TxRow key={t.id} tx={t} categories={categories} />
              ))}
            </ul>
          </section>
        );
      })}

      <AddTx categories={categories} accounts={accounts} today={today} />
    </>
  );
}

function amountView(t: FinTransaction) {
  switch (t.kind) {
    case "expense":
      return <b>{uah(t.amount, { exact: true, sign: "−" })}</b>;
    case "income":
    case "refund":
      return <b className="in">{uah(t.amount, { exact: true, sign: "+" })}</b>;
    case "transfer":
      return <b className="tr">⇄ {uah(t.amount, { exact: true })}</b>;
    case "ignored":
      return <b className="ig">{uah(t.amount, { exact: true })}</b>;
  }
}

function TxRow({ tx, categories }: { tx: FinTransaction; categories: FinCategory[] }) {
  const needsCategory = !tx.category && (tx.kind === "expense" || tx.kind === "income");
  const sub = [
    tx.kind === "transfer" || tx.kind === "ignored" || tx.kind === "refund" ? KIND_LABELS[tx.kind] : null,
    tx.category,
    tx.from_partner ? "від чоловіка" : null,
    tx.account,
    tx.occurred_time,
  ].filter(Boolean);
  return (
    <li>
      <details className="fn-tx">
        <summary className="fn-row">
          <span className="n">
            {tx.description || tx.note || KIND_LABELS[tx.kind]}
            <small>
              {needsCategory && <span className="fn-tag">Нерозібране · </span>}
              {tx.needs_review && <span className="fn-flag">перевірити · </span>}
              {sub.join(" · ")}
            </small>
          </span>
          {amountView(tx)}
        </summary>
        <div className="fn-edit">
          <ActionForm action={updateTxAction.bind(null, tx.id)}>
            <KindPicker value={tx.kind} kinds={["expense", "income", "refund", "transfer", "ignored"]} />
            <label>
              Категорія
              <CategorySelect categories={categories} value={tx.category_id} />
            </label>
            <label className="check">
              <input type="checkbox" name="remember" defaultChecked={needsCategory} /> Запам&apos;ятати для схожих
            </label>
            <label>
              …якщо опис містить
              <input name="rule_pattern" defaultValue={rulePatternFrom(tx.description)} />
            </label>
            <div className="two">
              <label>
                Сума, ₴
                <input name="amount" inputMode="decimal" defaultValue={uahInput(tx.amount)} required />
              </label>
              <label>
                Дата
                <input type="date" name="date" defaultValue={tx.occurred_on} required />
              </label>
            </div>
            <label>
              Опис
              <input name="description" defaultValue={tx.description} />
            </label>
            <label>
              Нотатка
              <input name="note" defaultValue={tx.note ?? ""} />
            </label>
            <label className="check">
              <input type="checkbox" name="from_partner" defaultChecked={tx.from_partner} /> Дохід від чоловіка
            </label>
            <div className="fn-actions">
              <button className="fn-btn">Зберегти</button>
              <DeleteButton action={deleteTxAction.bind(null, tx.id)} message={`Видалити «${tx.description || "операцію"}»?`} />
            </div>
          </ActionForm>
        </div>
      </details>
    </li>
  );
}
