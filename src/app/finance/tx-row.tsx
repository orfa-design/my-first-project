"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { uah, uahInput } from "@/lib/money";
import type { FinCategory, FinTransaction } from "@/lib/types";
import { deleteTxAction, updateTxAction } from "./actions";
import { ActionForm, DeleteButton } from "./action-form";
import { CategorySelect, KIND_LABELS, KindPicker } from "./fields";

const dayLabel = new Intl.DateTimeFormat("uk-UA", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
const net = (list: FinTransaction[]) => list.reduce((s, t) => s + (t.kind === "expense" ? t.amount : t.kind === "refund" ? -t.amount : 0), 0);

/** Операції по днях. */
export function TxDayList({ txs, patterns }: { txs: FinTransaction[]; patterns: Record<string, string> }) {
  const byDay = new Map<string, FinTransaction[]>();
  for (const t of txs) byDay.set(t.occurred_on, [...(byDay.get(t.occurred_on) ?? []), t]);
  return [...byDay.entries()].map(([day, list]) => {
    const total = net(list);
    return (
      <section key={day}>
        <div className="fn-day">
          <span>{dayLabel.format(new Date(`${day}T00:00:00Z`))}</span>
          {total > 0 && <span>−{uah(total)}</span>}
        </div>
        <ul>
          {list.map((t) => (
            <TxRow key={t.id} tx={t} pattern={patterns[t.id] ?? ""} />
          ))}
        </ul>
      </section>
    );
  });
}

/**
 * Категорія за місяць: кнопки «група · підкатегорії» з сумами і список операцій.
 * Усі операції групи вже на сторінці, тож перемикання — миттєве, без запиту до сервера.
 */
export function GroupBrowser({ txs, patterns, group, subs, initial }: {
  txs: FinTransaction[];
  patterns: Record<string, string>;
  group: { id: string; name: string };
  subs: { id: string; name: string }[];
  initial: string;
}) {
  const [sel, setSel] = useState(initial);
  const shown = useMemo(() => (sel === group.id ? txs : txs.filter((t) => t.category_id === sel)), [sel, group.id, txs]);
  const pick = (id: string) => {
    setSel(id);
    const url = new URL(window.location.href);
    url.searchParams.set("c", id);
    window.history.replaceState(window.history.state, "", url);
  };
  const own = net(txs.filter((t) => t.category_id === group.id));
  return (
    <>
      <nav className="fn-subnav" aria-label="Підкатегорії">
        <button type="button" onClick={() => pick(group.id)} className={`fn-chip${sel === group.id ? " on" : ""}`}>
          {group.name} <b>{uah(net(txs))}</b>
        </button>
        {subs.map((sc) => {
          const total = net(txs.filter((t) => t.category_id === sc.id));
          if (total === 0 && sc.id !== sel) return null;
          return (
            <button type="button" key={sc.id} onClick={() => pick(sc.id)} className={`fn-chip${sel === sc.id ? " on" : ""}`}>
              {sc.name} <b>{uah(total)}</b>
            </button>
          );
        })}
        {own !== 0 && <span className="fn-chip fn-chip-note">без підкатегорії · {uah(own)}</span>}
      </nav>
      {shown.length === 0 ? (
        <p className="fn-empty" style={{ marginTop: 16 }}>Операцій не знайдено.</p>
      ) : (
        <TxDayList txs={shown} patterns={patterns} />
      )}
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

/** Категорії для форм редагування — один раз на сторінку, а не в кожному рядку. */
const Categories = createContext<FinCategory[]>([]);
/** Повернення → витрати, до яких його можна прив'язати (рахує сервер). */
const RefundLinks = createContext<Record<string, { id: string; label: string }[]>>({});

export function TxCategories({ categories, links = {}, children }: {
  categories: FinCategory[];
  links?: Record<string, { id: string; label: string }[]>;
  children: ReactNode;
}) {
  return (
    <Categories.Provider value={categories}>
      <RefundLinks.Provider value={links}>{children}</RefundLinks.Provider>
    </Categories.Provider>
  );
}

/** Рядок операції. Форма редагування з'являється лише відкритою — так сторінка з сотнями операцій лишається легкою. */
function TxRow({ tx, pattern }: { tx: FinTransaction; pattern: string }) {
  const [open, setOpen] = useState(false);
  const needsCategory = !tx.category && (tx.kind === "expense" || tx.kind === "income");
  const sub = [
    tx.kind === "transfer" || tx.kind === "ignored" || tx.kind === "refund" ? KIND_LABELS[tx.kind] : null,
    tx.category,
    tx.from_partner ? "від чоловіка" : null,
    tx.kind === "refund" && tx.refund_of ? "за витрату" : null,
    tx.kind === "expense" && tx.refunded > 0 ? `повернули ${uah(tx.refunded, { exact: true })} → твоя частка ${uah(tx.amount - tx.refunded, { exact: true })}` : null,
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
  const links = useContext(RefundLinks)[tx.id];
  return (
        <div className="fn-edit">
          <ActionForm action={updateTxAction.bind(null, tx.id)}>
            <KindPicker value={tx.kind} kinds={["expense", "income", "refund", "transfer", "ignored"]} />
            <label>
              Категорія
              <CategorySelect categories={categories} value={tx.category_id} />
              <input type="hidden" name="category_was" value={tx.category_id ?? ""} />
            </label>
            {tx.kind === "refund" && links && (
              <label>
                За що повернули
                <select name="refund_of" defaultValue={tx.refund_of ?? ""}>
                  <option value="">— не прив&apos;язано —</option>
                  {links.map((l) => (
                    <option key={l.id} value={l.id}>{l.label}</option>
                  ))}
                </select>
                <input type="hidden" name="refund_of_was" value={tx.refund_of ?? ""} />
                <small className="fn-hint">Повернення візьме категорію витрати й відніметься з неї.</small>
              </label>
            )}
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
