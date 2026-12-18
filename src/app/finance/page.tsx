import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { getMonthSummary, investSummary, listAccounts, listInvestments, listCategories, listTransactions, shiftMonth } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import { uah } from "@/lib/money";
import { setViewAction } from "./actions";
import { TxDays } from "./tx-list";
import { AddTx, Shell } from "./ui";

// Огляд місяця: скільки витрачено, на що, з якою швидкістю і які платежі попереду.

export const metadata: Metadata = { title: "Фінанси" };

const MONTHS = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];
const MONTHS_SHORT = ["січ", "лют", "бер", "кві", "тра", "чер", "лип", "сер", "вер", "жов", "лис", "гру"];
// Кольори груп у частках: від найбільшої. Решта — сірі.
const PALETTE = ["#d4ff3a", "#f2f2ee", "#ff7a59", "#7cc4ff", "#c59bff", "#ffd36b", "#8a8a85", "#5a5a56", "#3f3f3b"];

export default function FinancePage({ searchParams }: PageProps<"/finance">) {
  return (
    <Shell current="/finance" searchParams={searchParams}>
      <Suspense fallback={<p className="fn-muted">Завантажую…</p>}>
        <Overview searchParams={searchParams} />
      </Suspense>
    </Shell>
  );
}

async function Overview({ searchParams }: { searchParams: PageProps<"/finance">["searchParams"] }) {
  await connection();
  const params = await searchParams;
  const today = todayKyiv();
  const thisMonth = today.slice(0, 7);
  const raw = Array.isArray(params.m) ? params.m[0] : params.m;
  const month = raw && /^\d{4}-\d{2}$/.test(raw) && raw <= thisMonth ? raw : thisMonth;
  // Вигляд «Куди йдуть гроші»: за категоріями (типово) чи витрати за датою — як вибрала востаннє.
  const view = (await cookies()).get("fn_view")?.value === "list" ? "list" : "groups";
  const [s, inv, positions, categories, accounts, txs] = await Promise.all([
    getMonthSummary(month, today),
    investSummary(month),
    listInvestments(),
    listCategories(),
    listAccounts(),
    view === "list" ? listTransactions({ month }) : Promise.resolve([]),
  ]);
  const spending = txs.filter((t) => t.kind === "expense" || t.kind === "refund");

  const [y, m] = month.split("-").map(Number);
  const isCurrent = month === thisMonth;
  const shares = s.groups.filter((g) => g.total > 0 && g.name !== "Повернення");
  const color = (i: number) => PALETTE[Math.min(i, PALETTE.length - 1)];
  const spentShare = s.income > 0 ? Math.round((s.spent / s.income) * 100) : null;
  const empty = s.spent === 0 && s.income === 0;

  return (
    <>
      <header>
        <div className="fn-kicker">Фінанси{y !== Number(thisMonth.slice(0, 4)) ? ` · ${y}` : ""}</div>
        <div className="fn-month">
          <Link href={`/finance?m=${shiftMonth(month, -1)}`} aria-label="Попередній місяць">‹</Link>
          <h1>{MONTHS[m - 1]}</h1>
          <Link href={`/finance?m=${shiftMonth(month, 1)}`} aria-label="Наступний місяць" aria-disabled={isCurrent || undefined}>›</Link>
        </div>
      </header>

      <section className="fn-hero">
        <div className="fn-lbl">Витрачено</div>
        <div className="fn-big">{uah(s.spent).replace(" ₴", "")} <small>₴</small></div>
        <div className="fn-inc">
          <div>
            <span className="fn-lbl">Отримано</span>
            <b>{uah(s.income)}</b>
          </div>
          {s.income_partner > 0 && <div className="fn-sub">з них від чоловіка · {uah(s.income_partner)}</div>}
          {s.prev_spent > 0 && (
            <div className="fn-sub">
              минулого місяця витрачено {uah(s.prev_spent)}
            </div>
          )}
        </div>
      </section>

      {s.pace.avg_per_day !== null && s.spent > 0 && (
        <>
          <section className="fn-pace">
            <div className="fn-pc">
              <div className="fn-lbl">У середньому</div>
              <b>{uah(s.pace.avg_per_day)}</b>
              <span>на день</span>
            </div>
            {s.pace.can_per_day !== null ? (
              <div className="fn-pc main">
                <div className="fn-lbl">Можна до кінця місяця</div>
                <b>~ {uah(s.pace.can_per_day)}</b>
                <span>на день · {s.pace.days_left} дн.</span>
              </div>
            ) : (
              <div className="fn-pc">
                <div className="fn-lbl">{isCurrent ? "Можна на день" : "Днів у місяці"}</div>
                <b>{isCurrent ? "—" : s.pace.days}</b>
                <span>{isCurrent ? "з'явиться, коли буде дохід" : "усього"}</span>
              </div>
            )}
          </section>
          {isCurrent && (
            <>
              <div className="fn-bar">
                {spentShare !== null && <span className={spentShare > 100 ? "over" : ""} style={{ width: `${Math.min(spentShare, 100)}%` }} />}
                <em style={{ left: `${(s.pace.elapsed / s.pace.days) * 100}%` }} />
              </div>
              <div className="fn-barlbl">
                <span>{s.pace.elapsed} з {s.pace.days} днів</span>
                {spentShare !== null && <span>{spentShare}% доходу витрачено</span>}
              </div>
            </>
          )}
        </>
      )}

      <section className="fn-sec">
        <h2>
          Куди йдуть гроші
          {!empty && (
            <form action={setViewAction} className="fn-view">
              <button name="view" value="groups" aria-pressed={view === "groups"}>Категорії</button>
              <button name="view" value="list" aria-pressed={view === "list"}>За датою</button>
            </form>
          )}
        </h2>
        {empty ? (
          <p className="fn-empty">
            Цього місяця ще нічого не записано. Надішли Claude скріни з банку або натисни «+», щоб додати витрату готівкою.
          </p>
        ) : view === "list" ? (
          <TxDays txs={spending} categories={categories} />
        ) : (
          <>
            {shares.length > 0 && (
              <div className="fn-stack" aria-hidden>
                {shares.map((g, i) => (
                  <span key={g.id ?? g.name} style={{ flex: g.total, background: g.id ? color(i) : "#3f3f3b" }} />
                ))}
              </div>
            )}
            <ul>
              {s.groups.map((g) => {
                const i = shares.indexOf(g);
                const change = g.prev > 0 && g.total > 0 ? Math.round(((g.total - g.prev) / g.prev) * 100) : null;
                const href = g.id
                  ? `/finance/transactions?m=${month}&c=${g.id}`
                  : g.name === "Повернення"
                    ? `/finance/transactions?m=${month}&k=refund`
                    : `/finance/transactions?u=1`;
                const row = (
                  <div className="fn-row">
                    <i className="fn-dot" style={{ ["--c" as string]: g.id && i >= 0 ? color(i) : "#3f3f3b" }} />
                    <span className="n">
                      {g.name}
                      {g.subs.length > 0 && <small>{g.subs.map((x) => x.name).join(" · ")}</small>}
                    </span>
                    <b>{uah(g.total)}</b>
                    <em className={change === null ? "" : change > 0 ? "up" : change < 0 ? "down" : ""}>
                      {change === null ? "" : `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change)}%`}
                    </em>
                  </div>
                );
                return (
                  <li key={g.id ?? g.name}>
                    {g.subs.length > 0 ? (
                      <details className="fn-cat">
                        <summary>{row}</summary>
                        <div className="fn-subs">
                          <ul>
                            {g.subs.map((x) => (
                              <li key={x.id}>
                                <Link href={`/finance/transactions?m=${month}&c=${x.id}`}>
                                  <span>{x.name}</span>
                                  <span>{uah(x.total)}</span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                          <Link href={href}>Усі операції →</Link>
                        </div>
                      </details>
                    ) : (
                      <Link href={href}>{row}</Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {isCurrent && (
        <section className="fn-sec">
          <h2>
            Найближчі платежі
            {s.recurring_due > 0 && <small>ще {uah(s.recurring_due)} цього місяця</small>}
          </h2>
          {s.upcoming.length === 0 ? (
            <p className="fn-empty">
              Регулярних платежів поки немає. Напиши Claude, наприклад: «оренда 8000 щомісяця 20-го», або додай у «Платежах».
            </p>
          ) : (
            <ul>
              {s.upcoming.map((r) => {
                const [, rm, rd] = r.next_date.split("-").map(Number);
                return (
                  <li key={r.id}>
                    <Link href="/finance/recurring" className="fn-row">
                      <span className={`fn-dt${r.overdue ? " late" : ""}`}>
                        {rd}
                        <small>{MONTHS_SHORT[rm - 1]}</small>
                      </span>
                      <span className="n">
                        {r.title}
                        {(r.installments_left !== null || r.overdue) && (
                          <small>
                            {r.overdue ? "мав бути сплачений · " : ""}
                            {r.installments_left !== null ? `ще ${r.installments_left} платеж.` : ""}
                          </small>
                        )}
                      </span>
                      <b>{uah(r.amount)}</b>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {inv.count > 0 && (
        <section className="fn-sec">
          <h2>
            Інвестиції
            <small>не рахуються у витратах</small>
          </h2>
          <div className="fn-inv">
            <div>
              <span>Зараз вкладено</span>
              <b>{uah(inv.current)}</b>
            </div>
            <div>
              <span>Заробила купонами</span>
              <b className="plus">+{uah(inv.income)}</b>
              {inv.income_month > 0 && <small>+{uah(inv.income_month)} цього місяця</small>}
            </div>
          </div>
          {positions.length > 0 && (
            <ul className="fn-pos">
              {positions.map((v) => {
                const result = v.returned + v.income - v.invested;
                return (
                  <li key={v.id} className="fn-row">
                    <span className="n">
                      {v.name}
                      <small>
                        {v.closed ? "погашена" : "працює"}
                        {v.invested > 0 ? ` · вкладено ${uah(v.invested, { exact: true })}` : ""}
                        {v.income > 0 ? ` · купони ${uah(v.income, { exact: true })}` : ""}
                      </small>
                    </span>
                    {v.closed ? (
                      <b className={result >= 0 ? "plus" : "minus"}>{result >= 0 ? "+" : "−"}{uah(Math.abs(result), { exact: true })}</b>
                    ) : (
                      <b>{uah(v.invested - v.returned, { exact: true })}</b>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {inv.closed_profit !== 0 && (
            <p className="fn-hint">Погашені разом принесли {inv.closed_profit > 0 ? "+" : "−"}{uah(Math.abs(inv.closed_profit), { exact: true })} понад вкладене.</p>
          )}
          <Link href="/finance/transactions?i=1" className="fn-more">Усі операції з інвестиціями →</Link>
        </section>
      )}

      {(s.uncategorized > 0 || s.needs_review > 0) && (
        <Link href={s.uncategorized > 0 ? "/finance/transactions?u=1" : "/finance/transactions?r=1"} className="fn-todo">
          <span>
            {s.uncategorized > 0 ? `Нерозібране · ${s.uncategorized}` : ""}
            {s.uncategorized > 0 && s.needs_review > 0 ? " · " : ""}
            {s.needs_review > 0 ? `перевірити · ${s.needs_review}` : ""}
          </span>
          <span>›</span>
        </Link>
      )}

      <AddTx categories={categories} accounts={accounts} today={today} />
    </>
  );
}
