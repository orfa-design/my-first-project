import { setBasisAction } from "./actions";

/** «За подіями / За карткою» — як рахувати місяць; діє на весь розділ (огляд, ліміти), тому стоїть угорі сторінки. */
export function BasisToggle({ basis }: { basis: "events" | "card" }) {
  return (
    <form action={setBasisAction} className="fn-view" aria-label="Як рахувати місяць">
      <button name="basis" value="events" aria-pressed={basis === "events"}>За подіями</button>
      <button name="basis" value="card" aria-pressed={basis === "card"}>За карткою</button>
    </form>
  );
}
