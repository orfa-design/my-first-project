import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import type { FinAccount, FinCategory, FinKind } from "@/lib/types";
import { addTxAction } from "./actions";
import { ActionForm } from "./action-form";
import { finText, finTitle } from "./fonts";
import "./finance.css";

// Спільне для сторінок фінансів: оболонка «Графіт», нижнє меню, кнопка «+», вибір категорії.

const TABS = [
  { href: "/finance", label: "Огляд" },
  { href: "/finance/transactions", label: "Операції" },
  { href: "/finance/recurring", label: "Платежі" },
  { href: "/finance/categories", label: "Категорії" },
];

/** Оболонка розділу. З searchParams вкладки «Огляд» і «Операції» тримають вибраний місяць (?m=…). */
export function Shell({ current, searchParams, children }: {
  current: string;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
  children: ReactNode;
}) {
  return (
    <div className={`fn ${finTitle.variable} ${finText.variable}`}>
      <main className="fn-wrap">
        <Link href="/" className="fn-back">← Усі розділи</Link>
        {children}
      </main>
      {searchParams ? (
        <Suspense fallback={<Tabs current={current} />}>
          <MonthTabs current={current} searchParams={searchParams} />
        </Suspense>
      ) : (
        <Tabs current={current} />
      )}
    </div>
  );
}

async function MonthTabs({ current, searchParams }: { current: string; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).m;
  const m = Array.isArray(raw) ? raw[0] : raw;
  return <Tabs current={current} month={m && /^\d{4}-\d{2}$/.test(m) ? m : undefined} />;
}

function Tabs({ current, month }: { current: string; month?: string }) {
  return (
    <nav className="fn-tabs" aria-label="Фінанси">
      <ul>
        {TABS.map((t) => {
          const keepsMonth = month && (t.href === "/finance" || t.href === "/finance/transactions");
          return (
            <li key={t.href}>
              <Link href={keepsMonth ? `${t.href}?m=${month}` : t.href} aria-current={t.href === current ? "page" : undefined}>{t.label}</Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export const KIND_LABELS: Record<FinKind, string> = {
  expense: "Витрата",
  refund: "Повернення",
  income: "Дохід",
  transfer: "Між своїми",
  ignored: "Не враховувати",
};

/** Список категорій: групи — optgroup; витрати й доходи окремо. */
export function CategorySelect({ categories, value, name = "category", empty = "— Нерозібране —" }: {
  categories: FinCategory[];
  value?: string | null;
  name?: string;
  empty?: string;
}) {
  const section = (kind: "expense" | "income") => {
    const groups = categories.filter((c) => c.kind === kind && !c.parent_id);
    return groups.map((g) => {
      const subs = categories.filter((c) => c.parent_id === g.id);
      return (
        <optgroup key={g.id} label={kind === "income" ? `Дохід: ${g.name}` : g.name}>
          <option value={g.id}>{g.name}{subs.length ? " (загалом)" : ""}</option>
          {subs.map((s) => (
            <option key={s.id} value={s.id}>{g.name} / {s.name}</option>
          ))}
        </optgroup>
      );
    });
  };
  return (
    <select name={name} defaultValue={value ?? ""}>
      <option value="">{empty}</option>
      {section("expense")}
      {section("income")}
    </select>
  );
}

export function KindPicker({ value = "expense", kinds = ["expense", "income", "refund", "transfer"] as FinKind[] }: { value?: FinKind; kinds?: FinKind[] }) {
  return (
    <div className="fn-seg" role="radiogroup" aria-label="Тип">
      {kinds.map((k) => (
        <label key={k}>
          <input type="radio" name="kind" value={k} defaultChecked={k === value} />
          <span>{KIND_LABELS[k]}</span>
        </label>
      ))}
    </div>
  );
}

/** Кнопка «+» і аркуш «Нова операція» (готівка чи будь-що вручну). */
export function AddTx({ categories, accounts, today }: { categories: FinCategory[]; accounts: FinAccount[]; today: string }) {
  return (
    <details className="fn-add">
      <summary aria-label="Додати операцію"><span>+</span></summary>
      <div className="fn-sheet">
        <div>
          <h2 className="fn-h2">Нова операція</h2>
          <ActionForm action={addTxAction} reset>
            <label className="fn-amount">
              Сума, ₴
              <input name="amount" inputMode="decimal" placeholder="0" required autoComplete="off" />
            </label>
            <KindPicker />
            <label>
              Що це
              <input name="description" placeholder="Кава, ринок, таксі…" />
            </label>
            <label>
              Категорія
              <CategorySelect categories={categories} />
            </label>
            <div className="two">
              <label>
                Дата
                <input type="date" name="date" defaultValue={today} required />
              </label>
              <label>
                Рахунок
                <select name="account" defaultValue="Готівка">
                  {accounts.map((a) => (
                    <option key={a.id} value={a.name}>{a.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="check">
              <input type="checkbox" name="from_partner" /> Дохід від чоловіка
            </label>
            <label>
              Нотатка
              <input name="note" />
            </label>
            <div className="fn-actions">
              <button className="fn-btn">Додати</button>
            </div>
          </ActionForm>
        </div>
      </div>
    </details>
  );
}
