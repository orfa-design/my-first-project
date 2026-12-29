import Link from "next/link";
import { uah } from "@/lib/money";
import type { FinCategory, FinPlan, FinPlanItem } from "@/lib/types";
import { ActionForm, DeleteButton } from "./action-form";
import { addPlanAction, deletePlanAction, planPaidAction } from "./actions";
import { CategorySelect } from "./fields";

// «Заплановано»: згорнутий підсумок місяця, під ним — разові пункти й регулярні платежі.

const MONTHS_SHORT = ["січ", "лют", "бер", "кві", "тра", "чер", "лип", "сер", "вер", "жов", "лис", "гру"];
const MONTHS_IN = ["січень", "лютий", "березень", "квітень", "травень", "червень", "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"];

/** Місяці для форми: від показаного на 11 місяців уперед від поточного. */
function formMonths(from: string, thisMonth: string): string[] {
  const out: string[] = [];
  const [ty, tm] = thisMonth.split("-").map(Number);
  for (let k = 0; k < 12; k++) {
    const d = new Date(Date.UTC(ty, tm - 1 + k, 1)).toISOString().slice(0, 7);
    if (d >= from) out.push(d);
  }
  return out;
}

export function monthName(month: string): string {
  return MONTHS_IN[Number(month.slice(5, 7)) - 1];
}

export function PlanSection({ plans, categories, months, today }: { plans: FinPlan[]; categories: FinCategory[]; months: string[]; today: string }) {
  const thisMonth = today.slice(0, 7);
  // У майбутньому місяці — один рядок, одразу розгорнутий.
  const single = plans.length === 1;
  return (
    <section className="fn-sec fn-plan">
      <h2>Заплановано</h2>
      {plans.map((p) => (
        <PlanMonth key={p.month} plan={p} current={p.month === thisMonth} open={single} />
      ))}
      <details className="fn-plan-add">
        <summary>+ Запланувати витрату</summary>
        <div className="fn-edit">
          <ActionForm action={addPlanAction} reset>
            <label>
              Що
              <input name="title" placeholder="Оренда в Дніпрі, внесок за навчання…" required />
            </label>
            <div className="two">
              <label>
                Сума, ₴
                <input name="amount" inputMode="decimal" placeholder="≈" required autoComplete="off" />
              </label>
              <label>
                Місяць
                <select name="month" defaultValue={months[0]}>
                  {formMonths(months[0], thisMonth).map((m) => (
                    <option key={m} value={m}>{monthName(m)}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Дата — якщо відома
              <input type="date" name="due_date" />
            </label>
            <label>
              Категорія
              <CategorySelect categories={categories.filter((c) => c.kind === "expense")} empty="— без категорії —" />
            </label>
            <label>
              Текст з опису банку — за бажанням
              <input name="match" placeholder="напр. ukrzaliznytsia" />
              <small className="fn-hint">Коли прийде витрата з таким текстом в описі, пункт сам стане сплаченим.</small>
            </label>
            <div className="fn-actions">
              <button className="fn-btn">Додати</button>
            </div>
          </ActionForm>
        </div>
      </details>
    </section>
  );
}

function PlanMonth({ plan, current, open: expanded }: { plan: FinPlan; current: boolean; open: boolean }) {
  const open = plan.items.filter((x) => !x.paid);
  const paid = plan.items.filter((x) => x.paid);
  return (
    <details className="fn-plan-m" open={expanded}>
      <summary className="fn-row">
        <span className="n">
          {current ? "Ще цього місяця" : `На ${monthName(plan.month)}`}
          <small>
            {plan.items.length === 0
              ? "нічого не заплановано"
              : [open.length ? `${open.length} до сплати` : null, paid.length ? `сплачено ${uah(plan.paid)}` : null].filter(Boolean).join(" · ")}
          </small>
        </span>
        <b>{uah(plan.left)}</b>
      </summary>
      {plan.items.length === 0 ? (
        <p className="fn-empty">Додай нижче, наприклад оренду в поїздці чи внесок за навчання. Регулярні платежі з «Платежів» з&apos;являться тут самі.</p>
      ) : (
        <ul>
          {[...open, ...paid].map((x) => (
            <PlanRow key={`${x.source}-${x.id}-${x.date ?? ""}-${x.paid}`} item={x} />
          ))}
        </ul>
      )}
    </details>
  );
}

function PlanRow({ item: x }: { item: FinPlanItem }) {
  const [, m, d] = x.date ? x.date.split("-").map(Number) : [];
  const sub = [x.overdue ? "мав бути сплачений" : null, x.category, x.source === "recurring" ? "регулярний" : null].filter(Boolean);
  const row = (
    <>
      <span className={`fn-dt${x.overdue ? " late" : ""}`}>
        {d ?? "—"}
        {m ? <small>{MONTHS_SHORT[m - 1]}</small> : null}
      </span>
      <span className="n">
        {x.title}
        {sub.length > 0 && <small>{sub.join(" · ")}</small>}
      </span>
      <b>{uah(x.amount)}</b>
    </>
  );
  return (
    <li className={x.paid ? "fn-plan-paid" : undefined}>
      {x.source === "recurring" ? (
        <Link href="/finance/recurring" className="fn-row">{row}</Link>
      ) : (
        <details className="fn-tx">
          <summary className="fn-row">{row}</summary>
          <div className="fn-actions fn-plan-acts">
            <form action={planPaidAction.bind(null, x.id, !x.paid)}>
              <button className="fn-btn">{x.paid ? "Ще не сплачено" : "✓ Сплачено"}</button>
            </form>
            <DeleteButton action={deletePlanAction.bind(null, x.id)} message={`Видалити «${x.title}» із запланованого?`} />
          </div>
        </details>
      )}
    </li>
  );
}
