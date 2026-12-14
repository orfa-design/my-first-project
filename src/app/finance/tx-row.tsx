"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { uah, uahInput } from "@/lib/money";
import type { FinCategory, FinTransaction } from "@/lib/types";
import { deleteTxAction, updateTxAction } from "./actions";
import { ActionForm, DeleteButton } from "./action-form";
import { CategorySelect, KIND_LABELS, KindPicker } from "./fields";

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

/** Категорії для форм редагування — один раз на сторінку, а не в кожному рядку. */
const Categories = createContext<FinCategory[]>([]);

export function TxCategories({ categories, children }: { categories: FinCategory[]; children: ReactNode }) {
  return <Categories.Provider value={categories}>{children}</Categories.Provider>;
}

/** Рядок операції. Форма редагування з'являється лише відкритою — так сторінка з сотнями операцій лишається легкою. */
export function TxRow({ tx, pattern }: { tx: FinTransaction; pattern: string }) {
  const [open, setOpen] = useState(false);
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
      <details className="fn-tx" onToggle={(e) => setOpen(e.currentTarget.open)}>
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
        {open && <TxEdit tx={tx} pattern={pattern} needsCategory={needsCategory} />}
      </details>
    </li>
  );
}

function TxEdit({ tx, pattern, needsCategory }: { tx: FinTransaction; pattern: string; needsCategory: boolean }) {
  const categories = useContext(Categories);
  return (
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
              <input name="rule_pattern" defaultValue={pattern} />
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
  );
}
