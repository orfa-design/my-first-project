import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { addMonths, listAccounts, listCategories, listRecurring } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import { uah, uahInput } from "@/lib/money";
import type { FinCategory, FinRecurring } from "@/lib/types";
import { deleteRecurringAction, paidRecurringAction, saveRecurringAction } from "../actions";
import { ActionForm, DeleteButton } from "../action-form";
import { AddTx, CategorySelect, Shell } from "../ui";

// Регулярні платежі: підписки, житло, навчання, розстрочки. Для планування — «Найближчі платежі» на огляді.

export const metadata: Metadata = { title: "Регулярні платежі" };

const dayMonth = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long", timeZone: "UTC" });
const PERIODS: [number, string][] = [[1, "щомісяця"], [2, "раз на 2 місяці"], [3, "раз на квартал"], [6, "раз на пів року"], [12, "щороку"]];
const periodLabel = (n: number) => PERIODS.find(([m]) => m === n)?.[1] ?? `раз на ${n} міс.`;

export default function RecurringPage() {
  return (
    // Окремої вкладки немає: сюди ведуть «Регулярні платежі →» і «Змінити платіж» з блоку «Заплановано» на огляді.
    <Shell current="/finance">
      <Link href="/finance" className="fn-up">‹ Огляд</Link>
      <h1 className="fn-title">Регулярні платежі</h1>
      <Suspense fallback={<p className="fn-muted">Завантажую…</p>}>
        <Recurring />
      </Suspense>
    </Shell>
  );
}

async function Recurring() {
  await connection();
  const today = todayKyiv();
  const [items, categories, accounts] = await Promise.all([listRecurring(), listCategories(), listAccounts()]);
  const active = items.filter((r) => r.active);
  const monthly = active.reduce((s, r) => s + r.amount / r.every_months, 0);

  return (
    <>
      {active.length > 0 && <p className="fn-muted" style={{ marginTop: 6 }}>≈ {uah(Math.round(monthly))} на місяць у середньому</p>}
      <section className="fn-sec">
        {items.length === 0 ? (
          <p className="fn-empty">
            Тут будуть підписки, комуналка, навчання, розстрочки. Напиши Claude («YouTube 90 щомісяця 14-го») або додай нижче.
            Якщо вказати, який текст стоїть в описі банку, оплата позначатиметься сама.
          </p>
        ) : (
          <ul>
            {items.map((r) => (
              <RecurringRow key={r.id} r={r} today={today} categories={categories} />
            ))}
          </ul>
        )}
      </section>

      <section className="fn-sec">
        <details className="fn-cat">
          <summary className="fn-todo" style={{ color: "var(--lime)" }}>
            <span>+ Регулярний платіж</span>
            <span>›</span>
          </summary>
          <div className="fn-edit">
            <RecurringForm categories={categories} today={today} />
          </div>
        </details>
      </section>

      <AddTx categories={categories} accounts={accounts} today={today} />
    </>
  );
}

function RecurringRow({ r, today, categories }: { r: FinRecurring; today: string; categories: FinCategory[] }) {
  const late = r.active && r.next_date < today;
  return (
    <li>
      <details className="fn-tx">
        <summary className="fn-row" style={r.active ? undefined : { opacity: 0.5 }}>
          <span className="n">
            {r.title}
            <small>
              {r.active ? (
                <>
                  {late ? <span className="fn-tag">мав бути {dayMonth.format(new Date(`${r.next_date}T00:00:00Z`))}</span> : `наступний ${dayMonth.format(new Date(`${r.next_date}T00:00:00Z`))}`}
                  {" · "}
                  {periodLabel(r.every_months)}
                  {r.installments_left !== null ? ` · ще ${r.installments_left}` : ""}
                </>
              ) : (
                "вимкнено"
              )}
              {r.category ? ` · ${r.category}` : ""}
            </small>
          </span>
          <b>{uah(r.amount, { exact: true })}</b>
        </summary>
        <div className="fn-edit">
          {r.active && (
            <form action={paidRecurringAction.bind(null, r.id)} style={{ marginBottom: 12 }}>
              <button className="fn-btn">✓ Сплачено за {dayMonth.format(new Date(`${r.next_date}T00:00:00Z`))}</button>
              <small className="fn-hint" style={{ display: "block", marginTop: 6 }}>
                Наступна дата стане {dayMonth.format(new Date(`${addMonths(r.next_date, r.every_months)}T00:00:00Z`))}. Скасувати — в «Заплановано» на огляді.
              </small>
            </form>
          )}
          <RecurringForm r={r} categories={categories} today={today} />
        </div>
      </details>
    </li>
  );
}

function RecurringForm({ r, categories, today }: { r?: FinRecurring; categories: FinCategory[]; today: string }) {
  return (
    <ActionForm action={saveRecurringAction.bind(null, r?.id ?? null)} reset={!r}>
      <label>
        Назва
        <input name="title" defaultValue={r?.title} placeholder="YouTube, оренда, навчання…" required />
      </label>
      <div className="two">
        <label>
          Сума, ₴
          <input name="amount" inputMode="decimal" defaultValue={r ? uahInput(r.amount) : ""} required />
        </label>
        <label>
          Наступна оплата
          <input type="date" name="next_date" defaultValue={r?.next_date ?? today} required />
        </label>
      </div>
      <div className="two">
        <label>
          Як часто
          <select name="every_months" defaultValue={String(r?.every_months ?? 1)}>
            {PERIODS.map(([m, label]) => (
              <option key={m} value={m}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          Розстрочка: лишилось
          <input name="installments_left" inputMode="numeric" defaultValue={r?.installments_left ?? ""} placeholder="—" />
        </label>
      </div>
      <label>
        Категорія
        <CategorySelect categories={categories} value={r?.category_id} empty="— без категорії —" />
      </label>
      <label>
        Текст в описі банку (щоб оплата позначалась сама)
        <input name="match" defaultValue={r?.match ?? ""} placeholder="youtube" />
      </label>
      <label>
        Нотатка
        <input name="note" defaultValue={r?.note ?? ""} />
      </label>
      {r && (
        <label className="check">
          <input type="hidden" name="active_toggle" value="1" />
          <input type="checkbox" name="active" defaultChecked={r.active} /> Активний
        </label>
      )}
      <div className="fn-actions">
        <button className="fn-btn">{r ? "Зберегти" : "Додати"}</button>
        {r && <DeleteButton action={deleteRecurringAction.bind(null, r.id)} message={`Видалити «${r.title}»?`} />}
      </div>
    </ActionForm>
  );
}
