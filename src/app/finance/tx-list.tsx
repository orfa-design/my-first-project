import { rulePatternFrom } from "@/lib/data/finance";
import { uah } from "@/lib/money";
import type { FinCategory, FinTransaction } from "@/lib/types";
import { TxCategories, TxRow } from "./tx-row";

// Операції по днях (найновіші вгорі). Торкнутися операції — змінити категорію, тип, нотатку.

const dayLabel = new Intl.DateTimeFormat("uk-UA", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });

export function TxDays({ txs, categories }: { txs: FinTransaction[]; categories: FinCategory[] }) {
  const byDay = new Map<string, FinTransaction[]>();
  for (const t of txs) byDay.set(t.occurred_on, [...(byDay.get(t.occurred_on) ?? []), t]);
  return (
    <TxCategories categories={categories}>
      {[...byDay.entries()].map(([day, list]) => {
    const net = list.reduce((s, t) => s + (t.kind === "expense" ? t.amount : t.kind === "refund" ? -t.amount : 0), 0);
    return (
      <section key={day}>
        <div className="fn-day">
          <span>{dayLabel.format(new Date(`${day}T00:00:00Z`))}</span>
          {net > 0 && <span>−{uah(net)}</span>}
        </div>
        <ul>
          {list.map((t) => (
            <TxRow key={t.id} tx={t} pattern={rulePatternFrom(t.description)} />
          ))}
        </ul>
      </section>
    );
  })}
    </TxCategories>
  );
}
