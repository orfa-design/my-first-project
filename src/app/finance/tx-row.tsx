"use client";

import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { uah, uahInput } from "@/lib/money";
import type { FinCategory, FinTransaction } from "@/lib/types";
import { deleteTxAction, findRefundTargetsAction, updateTxAction } from "./actions";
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
const OWN = "own";

export function GroupBrowser({ txs, patterns, group, subs, initial }: {
  txs: FinTransaction[];
  patterns: Record<string, string>;
  group: { id: string; name: string };
  subs: { id: string; name: string }[];
  initial: string;
}) {
  // Невідомий вибір (категорію перенесли чи видалили) — уся група, а не порожній список.
  const [sel, setSel] = useState(initial === group.id || subs.some((x) => x.id === initial) ? initial : group.id);
  // OWN — лише записане просто на групу, без підкатегорії.
  const shown = useMemo(
    () => (sel === group.id ? txs : txs.filter((t) => t.category_id === (sel === OWN ? group.id : sel))),
    [sel, group.id, txs],
  );
  // Вибрана кнопка може бути за краєм екрана — прокрутити до неї.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector(".fn-chip.on")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [sel]);
  const pick = (id: string) => {
    setSel(id);
    const url = new URL(window.location.href);
    url.searchParams.set("c", id);
    window.history.replaceState(window.history.state, "", url);
  };
  const own = net(txs.filter((t) => t.category_id === group.id));
  return (
    <>
      <nav ref={nav} className="fn-subnav" aria-label="Підкатегорії">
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
        {own !== 0 && (
          <button type="button" onClick={() => setSel(OWN)} className={`fn-chip${sel === OWN ? " on" : ""}`}>
            Без підкатегорії <b>{uah(own)}</b>
          </button>
        )}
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
/** Назви міток — підказки для поля «Мітка». */
const Tags = createContext<string[]>([]);

export function TxCategories({ categories, tags = [], children }: { categories: FinCategory[]; tags?: string[]; children: ReactNode }) {
  return (
    <Categories.Provider value={categories}>
      <Tags.Provider value={tags}>{children}</Tags.Provider>
    </Categories.Provider>
  );
}

const MONTHS_OF = ["січень", "лютий", "березень", "квітень", "травень", "червень", "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"];
function monthLabel(m: string): string {
  return `${MONTHS_OF[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
}

/** Місяць «за подіями», якщо він не той, що місяць списання (витрати й повернення). */
function budgetElsewhere(tx: FinTransaction): string | null {
  if (tx.kind !== "expense" && tx.kind !== "refund") return null;
  const m = tx.budget_month ?? tx.tag_month;
  return m && m !== tx.occurred_on.slice(0, 7) ? m : null;
}

/** Рядок операції. Форма редагування з'являється лише відкритою — так сторінка з сотнями операцій лишається легкою. */
function TxRow({ tx, pattern }: { tx: FinTransaction; pattern: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDetailsElement>(null);
  const needsCategory = !tx.category && (tx.kind === "expense" || tx.kind === "income");
  const sub = [
    tx.invest === "in" ? "вкладення" : tx.invest === "out" ? "повернення вкладень" : null,
    !tx.invest && (tx.kind === "transfer" || tx.kind === "ignored" || tx.kind === "refund") ? KIND_LABELS[tx.kind] : null,
    tx.category,
    tx.from_partner ? "від чоловіка" : null,
    tx.kind === "refund" && tx.refund_of ? "за витрату" : null,
    tx.kind === "expense" && tx.refunded > 0 ? `повернули ${uah(tx.refunded, { exact: true })} → твоя частка ${uah(tx.amount - tx.refunded, { exact: true })}` : null,
    budgetElsewhere(tx) ? `у бюджеті: ${monthLabel(budgetElsewhere(tx)!)}` : null,
    tx.account,
    tx.occurred_time,
  ].filter(Boolean);
  return (
    <li>
      <details ref={ref} className="fn-tx" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="fn-row">
          <span className="n">
            {tx.description || tx.note || KIND_LABELS[tx.kind]}
            <small>
              {needsCategory && <span className="fn-tag">Нерозібране · </span>}
              {tx.needs_review && <span className="fn-flag">перевірити · </span>}
              {tx.tag && <span className="fn-label">{tx.tag} · </span>}
              {sub.join(" · ")}
            </small>
          </span>
          {amountView(tx)}
        </summary>
        {open && <TxEdit tx={tx} pattern={pattern} needsCategory={needsCategory} onCancel={() => ref.current?.removeAttribute("open")} />}
      </details>
    </li>
  );
}

function TxEdit({ tx, pattern, needsCategory, onCancel }: {
  tx: FinTransaction;
  pattern: string;
  needsCategory: boolean;
  onCancel: () => void;
}) {
  const categories = useContext(Categories);
  const tags = useContext(Tags);
  return (
        <div className="fn-edit">
          <ActionForm action={updateTxAction.bind(null, tx.id)}>
            <KindPicker value={tx.kind} kinds={["expense", "income", "refund", "transfer", "ignored"]} />
            <label>
              Категорія
              <CategorySelect categories={categories} value={tx.category_id} />
              <input type="hidden" name="category_was" value={tx.category_id ?? ""} />
            </label>
            {tx.kind === "refund" && <RefundPicker tx={tx} />}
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
            <TagField value={tx.tag} tags={tags} />
            {(tx.kind === "expense" || tx.kind === "refund") && (
              <label>
                Віднести до місяця
                <input type="month" name="budget_month" defaultValue={tx.budget_month ?? ""} />
                <small className="fn-hint">
                  Для огляду «За подіями»: напр. квитки, куплені зараз на поїздку в березні.
                  {tx.tag_month && !tx.budget_month ? ` Зараз — ${monthLabel(tx.tag_month)}, за міткою.` : " Порожньо — як за міткою з датами чи за датою операції."}
                </small>
              </label>
            )}
            {(tx.kind === "transfer" || tx.kind === "expense" || tx.kind === "income") && (
              <label>
                Інвестиції
                <select name="invest" defaultValue={tx.invest ?? ""}>
                  <option value="">— ні —</option>
                  <option value="in">Вкладення</option>
                  <option value="out">Повернення вкладеного</option>
                </select>
                <small className="fn-hint">Вкладення — купила облігації чи поповнила брокера; повернення — погашення чи продаж. Не витрата й не дохід: стане переказом «Між своїми» і піде в блок «Інвестиції». Купони — дохід у «Відсотки й купони».</small>
              </label>
            )}
            <label className="check">
              <input type="checkbox" name="from_partner" defaultChecked={tx.from_partner} /> Дохід від чоловіка
            </label>
            <div className="fn-actions">
              <button className="fn-btn">Зберегти</button>
              <button type="button" className="fn-link" onClick={onCancel}>Скасувати</button>
              <DeleteButton action={deleteTxAction.bind(null, tx.id)} message={`Видалити «${tx.description || "операцію"}»?`} />
            </div>
          </ActionForm>
        </div>
  );
}

type Target = { id: string; label: string; linked: boolean };

/**
 * «За що повернули»: пошук витрати за назвою, категорією чи сумою. Список приходить із сервера
 * на вимогу — лише коли форма повернення відкрита.
 */
function RefundPicker({ tx }: { tx: FinTransaction }) {
  const [q, setQ] = useState("");
  const [atLeast, setAtLeast] = useState(true);
  const [items, setItems] = useState<Target[] | null>(null);
  const [chosen, setChosen] = useState<Target | null>(null);
  const [picked, setPicked] = useState<string>(tx.refund_of ?? "");
  const seq = useRef(0);

  useEffect(() => {
    const n = ++seq.current;
    const timer = setTimeout(async () => {
      const list = await findRefundTargetsAction(tx.id, q, atLeast);
      if (n !== seq.current) return;
      setItems(list);
      const linked = list.find((x) => x.linked);
      if (linked) setChosen((c) => c ?? linked);
    }, q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [tx.id, q, atLeast]);

  const current = picked ? (chosen?.id === picked ? chosen : items?.find((x) => x.id === picked) ?? null) : null;
  const list = (items ?? []).filter((x) => x.id !== picked);

  return (
    <div className="fn-pick">
      <span className="fn-pick-title">За що повернули</span>
      <input type="hidden" name="refund_of" value={picked} />
      <input type="hidden" name="refund_of_was" value={tx.refund_of ?? ""} />
      {picked ? (
        <div className="fn-pick-chosen">
          <span>{current?.label ?? "…"}</span>
          <button type="button" className="fn-link" onClick={() => setPicked("")}>Відв&apos;язати</button>
        </div>
      ) : (
        <p className="fn-hint">Не прив&apos;язано. Знайди витрату — повернення візьме її категорію й відніметься з неї.</p>
      )}
      <input
        type="search"
        value={q}
        placeholder="Пошук: назва, категорія або сума"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      />
      <label className="check">
        <input type="checkbox" checked={atLeast} onChange={(e) => setAtLeast(e.target.checked)} /> Лише витрати від {uah(tx.amount, { exact: true })}
      </label>
      <ul className="fn-pick-list" aria-busy={items === null}>
        {items === null && <li className="fn-hint">Шукаю…</li>}
        {items !== null && list.length === 0 && !(picked && items.length) && <li className="fn-hint">Нічого не знайдено.</li>}
        {list.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              onClick={() => {
                setChosen(x);
                setPicked(x.id);
              }}
            >
              {x.label}
            </button>
          </li>
        ))}
      </ul>
      <small className="fn-hint">
        {q ? "Шукаю за рік до повернення." : "Показано витрати за 4 місяці до повернення, найновіші вгорі."}
      </small>
    </div>
  );
}

/** Поле «Мітка»: вибрати наявну зі списку або вписати нову (створиться). Порожнє — без мітки. */
export function TagField({ value, tags }: { value?: string | null; tags: string[] }) {
  const id = useId();
  return (
    <label>
      Мітка
      <input name="tag" list={id} defaultValue={value ?? ""} placeholder="Напр. ✈️ Мадейра — за бажанням" autoComplete="off" />
      <datalist id={id}>
        {tags.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
    </label>
  );
}
