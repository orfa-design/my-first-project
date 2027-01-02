import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { limitTransactions, listAccounts, listCategories, listLimits, shiftMonth } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import { uah } from "@/lib/money";
import { setLimitAction } from "../actions";
import { AddTx, Shell } from "../ui";
import { BasisToggle } from "../basis-toggle";
import { LimitCard } from "./limit-card";
import { MONTHS, MONTHS_AT, MONTHS_OF } from "./months";

// Ліміти: групи категорій постійні (сторінка «Групи»), тут — лише сума на місяць і скільки ще можна.

export const metadata: Metadata = { title: "Ліміти" };

export default function LimitsPage({ searchParams }: PageProps<"/finance/limits">) {
  return (
    <Shell current="/finance/limits" searchParams={searchParams}>
      <Suspense fallback={<p className="fn-muted">Завантажую…</p>}>
        <Limits searchParams={searchParams} />
      </Suspense>
    </Shell>
  );
}

async function Limits({ searchParams }: { searchParams: PageProps<"/finance/limits">["searchParams"] }) {
  await connection();
  const params = await searchParams;
  const today = todayKyiv();
  const thisMonth = today.slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, 11);
  const raw = Array.isArray(params.m) ? params.m[0] : params.m;
  const month = raw && /^\d{4}-\d{2}$/.test(raw) && raw <= lastMonth ? raw : thisMonth;
  // «Витрачено» рахується так само, як на огляді (за подіями чи за карткою).
  const basis = (await cookies()).get("fn_basis")?.value === "card" ? "card" : "events";
  const [limits, categories, accounts] = await Promise.all([listLimits(month, basis), listCategories(), listAccounts()]);
  const txs = await Promise.all(limits.map((l) => limitTransactions(l.id, month, basis)));
  const [y, m] = month.split("-").map(Number);
  const prev = shiftMonth(month, -1);
  const prevLabel = `${MONTHS_AT[Number(prev.slice(5, 7)) - 1]}${prev.slice(0, 4) !== month.slice(0, 4) ? ` ${prev.slice(0, 4)}` : ""}`;
  const set = limits.filter((l) => l.amount !== null);
  const total = set.reduce((s, l) => s + l.amount!, 0);
  const spent = set.reduce((s, l) => s + Math.max(0, l.spent), 0);

  return (
    <>
      <header>
        <div className="fn-hero-top">
          <div className="fn-kicker">Ліміти{y !== Number(thisMonth.slice(0, 4)) ? ` · ${y}` : ""}</div>
          <BasisToggle basis={basis} />
        </div>
        <div className="fn-month">
          <Link href={`/finance/limits?m=${shiftMonth(month, -1)}`} aria-label="Попередній місяць">‹</Link>
          <h1>{MONTHS[m - 1]}</h1>
          <Link href={`/finance/limits?m=${shiftMonth(month, 1)}`} aria-label="Наступний місяць" aria-disabled={month >= lastMonth || undefined}>›</Link>
        </div>
      </header>

      {limits.length === 0 ? (
        <section className="fn-empty fn-lim-empty">
          <p>Груп лімітів ще немає.</p>
          <p className="fn-hint">Група — це кілька категорій під однією назвою, як «Одяг і косметика». Створюєш один раз, а щомісяця лише задаєш суму.</p>
          <Link href="/finance/limits/groups" className="fn-btn">Створити групу</Link>
        </section>
      ) : (
        <>
          <p className="fn-sub fn-lim-total">
            {set.length > 0 ? `Разом дозволено ${uah(total)} · витрачено ${uah(spent)}` : "Цього місяця лімітів ще не задано — натисни «Задати ліміт» біля групи."}
          </p>
          <ul className="fn-lims">
            {limits.map((l, i) => (
              <LimitCard key={`${l.id}-${month}`} limit={l} prevLabel={prevLabel} setAmount={setLimitAction.bind(null, l.id, month)}>
                {txs[i].length === 0 ? (
                  <p className="fn-hint">Цього місяця в цих категоріях ще нічого.</p>
                ) : (
                  <ul className="fn-lim-txs">
                    {txs[i].map((t) => (
                      <li key={t.id}>
                        <span>
                          {Number(t.occurred_on.slice(8, 10))} {MONTHS_OF[Number(t.occurred_on.slice(5, 7)) - 1].slice(0, 3)} · {t.description || t.note || "—"}
                          <small>{t.category}</small>
                        </span>
                        <b className={t.kind === "refund" ? "in" : ""}>{t.kind === "refund" ? "+" : "−"}{uah(t.amount, { exact: true })}</b>
                      </li>
                    ))}
                  </ul>
                )}
              </LimitCard>
            ))}
          </ul>
        </>
      )}

      <Link href="/finance/limits/groups" className="fn-more">Групи лімітів →</Link>

      <AddTx categories={categories} accounts={accounts} today={today} />
    </>
  );
}
