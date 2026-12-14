import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listAccounts, listCategories, listTransactions, shiftMonth } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import { FIN_KINDS } from "@/lib/schemas";
import type { FinKind } from "@/lib/types";
import { uah } from "@/lib/money";
import { TxDays } from "../tx-list";
import { AddTx, KIND_LABELS, Shell } from "../ui";

// Усі операції: по днях, з пошуком і фільтрами. Торкнутися операції — змінити категорію, тип, нотатку.

export const metadata: Metadata = { title: "Операції" };

const MONTHS = ["січень", "лютий", "березень", "квітень", "травень", "червень", "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"];

type Params = Awaited<PageProps<"/finance/transactions">["searchParams"]>;
const one = (p: Params, key: string) => {
  const v = p[key];
  return (Array.isArray(v) ? v[0] : v) || undefined;
};

export default function TransactionsPage({ searchParams }: PageProps<"/finance/transactions">) {
  return (
    <Shell current="/finance/transactions" searchParams={searchParams}>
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

  const category = categoryId ? categories.find((c) => c.id === categoryId) : undefined;
  // Усередині категорії — перемикач між групою та її підкатегоріями з сумами за місяць.
  const group = category ? (category.parent_id ? categories.find((c) => c.id === category.parent_id) : category) : undefined;
  const subs = group ? categories.filter((c) => c.parent_id === group.id) : [];
  const groupTxs =
    group && !allTime && !kind ? (group.id === categoryId ? txs : await listTransactions({ month, categoryId: group.id })) : [];
  const net = (list: typeof txs) => list.reduce((s, t) => s + (t.kind === "expense" ? t.amount : t.kind === "refund" ? -t.amount : 0), 0);
  const subTotal = (id: string) => net(groupTxs.filter((t) => t.category_id === id));
  const [y, m] = month.split("-").map(Number);
  const link = (extra: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries({ m: allTime ? undefined : month, c: categoryId, k: kind, ...extra })) if (v) sp.set(k, v);
    return `/finance/transactions${sp.size ? `?${sp}` : ""}`;
  };

  return (
    <>
      {!allTime && (category || kind) && (
        <Link href={`/finance?m=${month}`} className="fn-up">‹ Огляд · {MONTHS[m - 1]}</Link>
      )}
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
        {!category && !kind && (
          <Link href={uncategorized ? "/finance/transactions" : "/finance/transactions?u=1"} className={`fn-chip${uncategorized ? " on" : ""}`}>Нерозібране</Link>
        )}
        {category && !(group && groupTxs.length) && <span className="fn-chip on">{category.path}</span>}
        {kind && <span className="fn-chip on">{KIND_LABELS[kind]}</span>}
        {(q || review) && <Link href="/finance/transactions" className="fn-chip on">Скинути ✕</Link>}
      </div>

      {group && groupTxs.length > 0 && (
        <nav className="fn-subnav" aria-label="Підкатегорії">
          <Link href={link({ c: group.id })} className={`fn-chip${categoryId === group.id ? " on" : ""}`}>
            {group.name} <b>{uah(net(groupTxs))}</b>
          </Link>
          {subs.map((sc) => {
            const total = subTotal(sc.id);
            if (total === 0 && sc.id !== categoryId) return null;
            return (
              <Link key={sc.id} href={link({ c: sc.id })} className={`fn-chip${categoryId === sc.id ? " on" : ""}`}>
                {sc.name} <b>{uah(total)}</b>
              </Link>
            );
          })}
          {subTotal(group.id) !== 0 && (
            <span className="fn-chip fn-chip-note">без підкатегорії · {uah(subTotal(group.id))}</span>
          )}
        </nav>
      )}

      {txs.length === 0 && (
        <p className="fn-empty" style={{ marginTop: 16 }}>
          {uncategorized ? "Усе розкладено по категоріях." : "Операцій не знайдено."}
        </p>
      )}

      <TxDays txs={txs} categories={categories} />

      <AddTx categories={categories} accounts={accounts} today={today} />
    </>
  );
}
