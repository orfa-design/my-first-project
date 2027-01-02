import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { getMonthSummary, getPlans, investSummary, listAccounts, listInvestments, listCategories, listTransactions, shiftMonth } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import { uah } from "@/lib/money";
import { setBasisAction, setViewAction } from "./actions";
import { PlanSection } from "./plan";
import { TxDays } from "./tx-list";
import { AddTx, Shell } from "./ui";

// Огляд місяця: скільки витрачено, на що і що ще заплановано (доходи тут не показуємо).

export const metadata: Metadata = { title: "Фінанси" };

const MONTHS = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];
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
  // Уперед — на 11 місяців (назви місяців не повторюються): там лише «Заплановано» (регулярні платежі й разові пункти).
  const lastMonth = shiftMonth(thisMonth, 11);
  const month = raw && /^\d{4}-\d{2}$/.test(raw) && raw <= lastMonth ? raw : thisMonth;
  const isFuture = month > thisMonth;
  // Вигляд «Куди йдуть гроші»: за категоріями (типово) чи витрати за датою — як вибрала востаннє.
  const jar = await cookies();
  const view = jar.get("fn_view")?.value === "list" ? "list" : "groups";
  // Місяць операції: «за подіями» (квитки на березневу поїздку — у березні) чи «за карткою» (коли списали).
  const basis = jar.get("fn_basis")?.value === "card" ? "card" : "events";
  const isCurrent = month === thisMonth;
  const planMonths = isFuture ? [month] : [thisMonth, shiftMonth(thisMonth, 1)];
  const [s, inv, positions, categories, accounts, txs, plans] = await Promise.all([
    getMonthSummary(month, today, basis),
    investSummary(month),
    listInvestments(),
    listCategories(),
    listAccounts(),
    view === "list" ? listTransactions({ month, basis }) : Promise.resolve([]),
    isCurrent || isFuture ? getPlans(planMonths, today) : Promise.resolve([]),
  ]);
  const planLeft = plans[0]?.left ?? 0;
  const spending = txs.filter((t) => t.kind === "expense" || t.kind === "refund");

  const [y, m] = month.split("-").map(Number);
  const shares = s.groups.filter((g) => g.total > 0 && g.name !== "Повернення");
  const color = (i: number) => PALETTE[Math.min(i, PALETTE.length - 1)];
  const empty = s.spent === 0 && s.income === 0;

  return (
    <>
      <header>
        <div className="fn-kicker">Фінанси{y !== Number(thisMonth.slice(0, 4)) ? ` · ${y}` : ""}</div>
        <div className="fn-month">
          <Link href={`/finance?m=${shiftMonth(month, -1)}`} aria-label="Попередній місяць">‹</Link>
          <h1>{MONTHS[m - 1]}</h1>
          <Link href={`/finance?m=${shiftMonth(month, 1)}`} aria-label="Наступний місяць" aria-disabled={month >= lastMonth || undefined}>›</Link>
        </div>
        {/* Вкладки «Операції» немає: пошук по всіх місяцях — звідси. */}
        <form className="fn-filters" action="/finance/transactions" role="search">
          <input name="q" placeholder="Пошук: Сільпо, таксі…" type="search" aria-label="Пошук операцій" />
        </form>
      </header>

      {isFuture ? (
        <>
          <section className="fn-hero">
            <div className="fn-lbl">Заплановано</div>
            <div className="fn-big">{uah(planLeft).replace(" ₴", "")} <small>₴</small></div>
            <div className="fn-inc">
              <div className="fn-sub">Витрат ще немає — місяць не почався. Тут те, що вже відомо наперед.</div>
            </div>
          </section>
          <PlanSection plans={plans} categories={categories} months={planMonths} today={today} />
        </>
      ) : (
      <>

      <section className="fn-hero">
        <div className="fn-hero-top">
          <div className="fn-lbl">Витрачено</div>
          <form action={setBasisAction} className="fn-view" aria-label="Як рахувати місяць">
            <button name="basis" value="events" aria-pressed={basis === "events"}>За подіями</button>
            <button name="basis" value="card" aria-pressed={basis === "card"}>За карткою</button>
          </form>
        </div>
        <div className="fn-big">{uah(s.spent).replace(" ₴", "")} <small>₴</small></div>
        <div className="fn-inc">
          {planLeft > 0 && (
            <>
              <div>
                <span className="fn-lbl">Разом за місяць вийде</span>
                <b>≈ {uah(s.spent + planLeft)}</b>
              </div>
              <div className="fn-sub">з них ще заплановано · {uah(planLeft)}</div>
            </>
          )}
          {s.prev_spent > 0 && (
            <div className="fn-sub">
              минулого місяця витрачено {uah(s.prev_spent)}
            </div>
          )}
          <div className="fn-sub">
            {basis === "events"
              ? "Поїздки (мітка з датами) — у місяці поїздки, навіть якщо оплачено раніше."
              : "Кожна витрата — у місяці, коли гроші списали."}
          </div>
        </div>
      </section>

      {isCurrent && <PlanSection plans={plans} categories={categories} months={planMonths} today={today} />}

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
                            {/* Витрати, записані просто на групу, — щоб підкатегорії складались у суму групи. */}
                            {Math.round(g.total - g.subs.reduce((t, x) => t + x.total, 0)) !== 0 && (
                              <li>
                                <Link href={href}>
                                  <span>Без підкатегорії</span>
                                  <span>{uah(g.total - g.subs.reduce((t, x) => t + x.total, 0))}</span>
                                </Link>
                              </li>
                            )}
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

      </>
      )}

      <AddTx categories={categories} accounts={accounts} today={today} />
    </>
  );
}
