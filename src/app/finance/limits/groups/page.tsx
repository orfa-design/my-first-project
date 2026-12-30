import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listCategories, listLimitGroups } from "@/lib/data/finance";
import type { FinCategory, FinLimitGroup } from "@/lib/types";
import { ActionForm, DeleteButton } from "../../action-form";
import { addLimitGroupAction, deleteLimitGroupAction, editLimitGroupAction, hideLimitGroupAction } from "../../actions";
import { Shell } from "../../ui";
import { HideButton } from "./hide-button";

// Групи лімітів — як мітки: назва й категорії задаються один раз, а сума — щомісяця на сторінці «Ліміти».

export const metadata: Metadata = { title: "Групи лімітів" };

export default function LimitGroupsPage() {
  return (
    <Shell current="/finance/limits">
      <Suspense fallback={<p className="fn-muted">Завантажую…</p>}>
        <Groups />
      </Suspense>
    </Shell>
  );
}

async function Groups() {
  await connection();
  const [groups, categories] = await Promise.all([listLimitGroups(), listCategories()]);
  const shown = groups.filter((g) => !g.hidden);
  const hidden = groups.filter((g) => g.hidden);
  const row = (g: FinLimitGroup) => (
    <li key={g.id}>
      <details className="fn-lim-g">
        <summary>
          <span className="n">
            <b>{g.title}</b>
            <small>{g.categories.join(" · ") || "категорії видалено"}</small>
          </span>
          <span className="fn-muted">✎</span>
        </summary>
        <div className="fn-edit">
          <ActionForm action={editLimitGroupAction.bind(null, g.id)}>
            <label>
              Назва
              <input name="title" defaultValue={g.title} required />
            </label>
            <CategoryChecks categories={categories} groups={groups} current={g} />
            <p className="fn-hint">Зміна складу перерахує «витрачено» й за минулі місяці.</p>
            <div className="fn-actions">
              <button className="fn-btn">Зберегти</button>
              <HideButton action={hideLimitGroupAction.bind(null, g.id, !g.hidden)} hidden={g.hidden} />
              <DeleteButton
                action={deleteLimitGroupAction.bind(null, g.id)}
                message={`Видалити групу «${g.title}»${g.months ? ` разом із сумами за ${g.months} міс.` : ""}? Щоб лише прибрати її з місяців, краще сховати.`}
              />
            </div>
          </ActionForm>
        </div>
      </details>
    </li>
  );

  return (
    <>
      <Link href="/finance/limits" className="fn-up">‹ Ліміти</Link>
      <h1 className="fn-title">Групи лімітів</h1>
      <p className="fn-hint">Група — кілька категорій під однією назвою. Категорія може бути лише в одній групі, щоб покупка не рахувалась двічі.</p>

      {shown.length > 0 && <ul className="fn-lim-gs">{shown.map(row)}</ul>}

      <details className="fn-plan-add" open={groups.length === 0}>
        <summary>+ Нова група</summary>
        <div className="fn-edit">
          <ActionForm action={addLimitGroupAction} reset>
            <label>
              Назва
              <input name="title" placeholder="Одяг і косметика" required />
            </label>
            <CategoryChecks categories={categories} groups={groups} />
            <div className="fn-actions">
              <button className="fn-btn">Створити</button>
            </div>
          </ActionForm>
        </div>
      </details>

      {hidden.length > 0 && (
        <details className="fn-lim-hidden">
          <summary>Сховані · {hidden.length}</summary>
          <ul className="fn-lim-gs">{hidden.map(row)}</ul>
        </details>
      )}
    </>
  );
}

/**
 * Галочки категорій витрат: група категорій — разом із підкатегоріями.
 * Зайняте іншою групою лімітів — неактивне з підписом, у якій воно.
 */
function CategoryChecks({ categories, groups, current }: { categories: FinCategory[]; groups: FinLimitGroup[]; current?: FinLimitGroup }) {
  const roots = categories.filter((c) => c.kind === "expense" && !c.parent_id);
  const owner = new Map<string, string>();
  for (const g of groups) if (g.id !== current?.id) for (const id of g.category_ids) owner.set(id, g.title);
  const mine = new Set(current?.category_ids ?? []);
  // Зайнято, якщо в іншій групі сама категорія, її група чи (для групи категорій) хоч одна підкатегорія.
  const takenBy = (c: FinCategory) =>
    owner.get(c.id) ??
    (c.parent_id ? owner.get(c.parent_id) : categories.filter((s) => s.parent_id === c.id).map((s) => owner.get(s.id)).find(Boolean));
  const box = (c: FinCategory, label: React.ReactNode, sub = false) => {
    const taken = takenBy(c);
    return (
      <label key={c.id} className={`check${sub ? " sub" : ""}${taken ? " taken" : ""}`}>
        <input type="checkbox" name="category" value={c.id} defaultChecked={mine.has(c.id)} disabled={!!taken} /> {label}
        {taken && <small> · у «{taken}»</small>}
      </label>
    );
  };
  return (
    <fieldset className="fn-lim-cats">
      <legend>Категорії</legend>
      {roots.map((g) => {
        const subs = categories.filter((c) => c.parent_id === g.id);
        return (
          <div key={g.id} className="fn-lim-group">
            {box(g, <><b>{g.name}</b>{subs.length > 0 && <small> — уся група</small>}</>)}
            {subs.map((s) => box(s, s.name, true))}
          </div>
        );
      })}
    </fieldset>
  );
}
