import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { limitMonths, limitTransactions, listAccounts, listCategories, listLimits, shiftMonth } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import { uah } from "@/lib/money";
import type { FinCategory } from "@/lib/types";
import { ActionForm } from "../action-form";
import { addLimitAction, copyLimitsAction, deleteLimitAction, editLimitAction } from "../actions";
import { AddTx, Shell } from "../ui";
import { LimitCard } from "./limit-card";

// Ліміти: «на ці категорії цього місяця дозволяю собі не більше N» — і скільки ще можна.

export const metadata: Metadata = { title: "Ліміти" };

const MONTHS = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];
const MONTHS_OF = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
const MONTHS_IN = ["січень", "лютий", "березень", "квітень", "травень", "червень", "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"];
const label = (m: string, list: string[]) => `${list[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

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
  const [limits, months, categories, accounts] = await Promise.all([listLimits(month, basis), limitMonths(), listCategories(), listAccounts()]);
  const txs = await Promise.all(limits.map((l) => limitTransactions(l.id, basis)));
  const [y, m] = month.split("-").map(Number);
  const sources = months.filter((x) => x !== month);
  // За замовчуванням — найближчий попередній місяць з лімітами, інакше найсвіжіший.
  const defaultSource = sources.find((x) => x < month) ?? sources[0];
  const total = limits.reduce((s, l) => s + l.amount, 0);
  const spent = limits.reduce((s, l) => s + Math.max(0, l.spent), 0);

  return (
    <>
      <header>
        <div className="fn-kicker">Ліміти{y !== Number(thisMonth.slice(0, 4)) ? ` · ${y}` : ""}</div>
        <div className="fn-month">
          <Link href={`/finance/limits?m=${shiftMonth(month, -1)}`} aria-label="Попередній місяць">‹</Link>
          <h1>{MONTHS[m - 1]}</h1>
          <Link href={`/finance/limits?m=${shiftMonth(month, 1)}`} aria-label="Наступний місяць" aria-disabled={month >= lastMonth || undefined}>›</Link>
        </div>
      </header>

      {limits.length > 0 ? (
        <>
          <p className="fn-sub fn-lim-total">
            Разом дозволено {uah(total)} · витрачено {uah(spent)}
          </p>
          <ul className="fn-lims">
            {limits.map((l, i) => (
              <LimitCard key={l.id} limit={l} edit={editLimitAction.bind(null, l.id)} onDelete={deleteLimitAction.bind(null, l.id)}>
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
      ) : (
        <section className="fn-empty fn-lim-empty">
          <p>На {label(month, MONTHS_IN)} лімітів ще немає.</p>
          {defaultSource && (
            <ActionForm action={copyLimitsAction.bind(null, month)} className="fn-form">
              <label>
                Скопіювати з
                <select name="from" defaultValue={defaultSource}>
                  {sources.map((x) => (
                    <option key={x} value={x}>{label(x, MONTHS_IN)}</option>
                  ))}
                </select>
              </label>
              <div className="fn-actions">
                <button className="fn-btn">Скопіювати</button>
              </div>
            </ActionForm>
          )}
          <p className="fn-hint">{defaultSource ? "Або почни з нуля — додай ліміт нижче." : "Додай перший ліміт нижче."}</p>
        </section>
      )}

      <details className="fn-plan-add" open={limits.length === 0 && !defaultSource}>
        <summary>+ Новий ліміт</summary>
        <div className="fn-edit">
          <ActionForm action={addLimitAction.bind(null, month)} reset>
            <label>
              Назва
              <input name="title" placeholder="Краса й одяг" required />
            </label>
            <label>
              Не більше, ₴ на місяць
              <input name="amount" inputMode="decimal" placeholder="10000" required autoComplete="off" />
            </label>
            <fieldset className="fn-lim-cats">
              <legend>Категорії</legend>
              <CategoryChecks categories={categories} />
            </fieldset>
            <div className="fn-actions">
              <button className="fn-btn">Додати</button>
            </div>
          </ActionForm>
        </div>
      </details>

      <AddTx categories={categories} accounts={accounts} today={today} />
    </>
  );
}

/** Групи витрат з підкатегоріями: група — усі її підкатегорії разом. */
function CategoryChecks({ categories }: { categories: FinCategory[] }) {
  const groups = categories.filter((c) => c.kind === "expense" && !c.parent_id);
  return (
    <>
      {groups.map((g) => {
        const subs = categories.filter((c) => c.parent_id === g.id);
        return (
          <div key={g.id} className="fn-lim-group">
            <label className="check">
              <input type="checkbox" name="category" value={g.id} /> <b>{g.name}</b>
              {subs.length > 0 && <small> — уся група</small>}
            </label>
            {subs.map((s) => (
              <label key={s.id} className="check sub">
                <input type="checkbox" name="category" value={s.id} /> {s.name}
              </label>
            ))}
          </div>
        );
      })}
    </>
  );
}
