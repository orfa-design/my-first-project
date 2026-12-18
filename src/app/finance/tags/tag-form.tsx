import { addTagAction } from "../actions";
import { ActionForm } from "../action-form";

/** Нова мітка або зміна наявної: назва й (за бажанням) дні. */
export function TagForm({ tag, action = addTagAction }: {
  tag?: { name: string; start_date: string | null; end_date: string | null };
  action?: typeof addTagAction;
}) {
  return (
    <ActionForm action={action} reset={!tag}>
      <label>
        Назва
        <input name="name" defaultValue={tag?.name} placeholder="✈️ Мадейра" required maxLength={60} />
      </label>
      <div className="two">
        <label>
          З
          <input type="date" name="start_date" defaultValue={tag?.start_date ?? ""} />
        </label>
        <label>
          По
          <input type="date" name="end_date" defaultValue={tag?.end_date ?? ""} />
        </label>
      </div>
      <small className="fn-hint">Дати — за бажанням: тоді сайт запропонує позначити всі витрати за ці дні, а нова операція в ці дні отримає мітку сама.</small>
      <div className="fn-actions">
        <button className="fn-btn">{tag ? "Зберегти" : "Створити"}</button>
      </div>
    </ActionForm>
  );
}
