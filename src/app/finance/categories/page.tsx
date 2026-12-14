import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { listAccounts, listCategories, listRules } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import type { FinCategory, FinRule } from "@/lib/types";
import { addCategoryAction, deleteCategoryAction, editCategoryAction } from "../actions";
import { ActionForm } from "../action-form";
import { AddTx, KIND_LABELS, Shell } from "../ui";

// Категорії у два рівні: перейменувати (однакові назви зливаються), перенести в іншу групу, видалити.

export const metadata: Metadata = { title: "Категорії" };

export default function CategoriesPage() {
  return (
    <Shell current="/finance/categories">
      <h1 className="fn-title">Категорії</h1>
      <Suspense fallback={<p className="fn-muted">Завантажую…</p>}>
        <Categories />
      </Suspense>
    </Shell>
  );
}

async function Categories() {
  await connection();
  const [categories, rules, accounts] = await Promise.all([listCategories(), listRules(), listAccounts()]);
  const section = (kind: "expense" | "income", title: string) => {
    const groups = categories.filter((c) => c.kind === kind && !c.parent_id);
    return (
      <section className="fn-sec">
        <h2>{title}</h2>
        {groups.length === 0 ? (
          <p className="fn-empty">Поки порожньо — Claude створить категорії, коли розбиратиме перші операції.</p>
        ) : (
          <ul>
            {groups.map((g) => (
              <li key={g.id}>
                <CategoryRow c={g} groups={groups} rules={rules} />
                <ul style={{ paddingLeft: 18 }}>
                  {categories
                    .filter((c) => c.parent_id === g.id)
                    .map((c) => (
                      <li key={c.id}>
                        <CategoryRow c={c} groups={groups} rules={rules} />
                      </li>
                    ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };
  const typeRules = rules.filter((r) => !r.category_id && r.kind);

  return (
    <>
      <p className="fn-muted" style={{ marginTop: 6, fontSize: 14 }}>
        Перейменуй у назву, яка вже є поруч, — категорії зіллються разом з операціями.
      </p>
      {section("expense", "Витрати")}
      {section("income", "Доходи")}

      <section className="fn-sec">
        <details className="fn-cat">
          <summary className="fn-todo" style={{ color: "var(--lime)" }}>
            <span>+ Категорія</span>
            <span>›</span>
          </summary>
          <div className="fn-edit">
            <ActionForm action={addCategoryAction} reset>
              <label>
                Назва
                <input name="name" required placeholder="Кафе" />
              </label>
              <label>
                Група (порожньо — сама стане групою)
                <input name="parent" list="fn-groups" placeholder="Їжа" />
                <datalist id="fn-groups">
                  {categories.filter((c) => !c.parent_id).map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </label>
              <label>
                Це
                <select name="kind" defaultValue="expense">
                  <option value="expense">витрати</option>
                  <option value="income">доходи</option>
                </select>
              </label>
              <div className="fn-actions">
                <button className="fn-btn">Додати</button>
              </div>
            </ActionForm>
          </div>
        </details>
      </section>

      {typeRules.length > 0 && (
        <section className="fn-sec">
          <h2>Не витрати й не доходи <small>за правилами</small></h2>
          <ul>
            {typeRules.map((r) => (
              <li key={r.id} className="fn-row">
                <span className="n">«{r.pattern}»</span>
                <span className="fn-muted" style={{ fontSize: 13 }}>{KIND_LABELS[r.kind!]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AddTx categories={categories} accounts={accounts} today={todayKyiv()} />
    </>
  );
}

function CategoryRow({ c, groups, rules }: { c: FinCategory; groups: FinCategory[]; rules: FinRule[] }) {
  const own = rules.filter((r) => r.category_id === c.id);
  return (
    <details className="fn-tx">
      <summary className="fn-row">
        <span className="n">
          {c.name}
          {own.length > 0 && <small>{own.map((r) => r.pattern).join(", ")}</small>}
        </span>
        <span className="fn-muted" style={{ fontSize: 13 }}>{c.uses || ""}</span>
      </summary>
      <div className="fn-edit">
        <ActionForm action={editCategoryAction.bind(null, c.id)}>
          <label>
            Назва
            <input name="name" defaultValue={c.name} required />
          </label>
          <label>
              Група
              <input type="hidden" name="parent_was" value={c.parent_id ?? ""} />
              <select name="parent" defaultValue={c.parent_id ?? ""}>
                <option value="">— сама є групою —</option>
                {groups
                  .filter((g) => g.id !== c.id)
                  .map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
              </select>
            </label>
          <div className="fn-actions">
            <button className="fn-btn">Зберегти</button>
          </div>
        </ActionForm>
        <ActionForm action={deleteCategoryAction.bind(null, c.id)} className="fn-actions">
          <button className="fn-link danger">Видалити категорію{c.uses ? ` (${c.uses} операцій стануть нерозібраними)` : ""}</button>
        </ActionForm>
      </div>
    </details>
  );
}
