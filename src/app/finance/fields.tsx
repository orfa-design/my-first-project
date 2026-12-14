import type { FinCategory, FinKind } from "@/lib/types";

// Поля форм фінансів без серверних залежностей: ними користуються і серверні сторінки, і клієнтський рядок операції.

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
