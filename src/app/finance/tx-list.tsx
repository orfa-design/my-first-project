import { rulePatternFrom } from "@/lib/data/finance";
import { uah, uahInput } from "@/lib/money";
import type { FinCategory, FinTransaction } from "@/lib/types";
import { deleteTxAction, updateTxAction } from "./actions";
import { ActionForm, DeleteButton } from "./action-form";
import { CategorySelect, KIND_LABELS, KindPicker } from "./ui";

// Операції по днях (найновіші вгорі). Торкнутися операції — змінити категорію, тип, нотатку.

const dayLabel = new Intl.DateTimeFormat("uk-UA", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });

export function TxDays({ txs, categories }: { txs: FinTransaction[]; categories: FinCategory[] }) {
  const byDay = new Map<string, FinTransaction[]>();
  for (const t of txs) byDay.set(t.occurred_on, [...(byDay.get(t.occurred_on) ?? []), t]);
  return [...byDay.entries()].map(([day, list]) => {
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
  });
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
