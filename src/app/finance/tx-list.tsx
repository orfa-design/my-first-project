import { listTags, rulePatternFrom } from "@/lib/data/finance";
import type { FinCategory, FinTransaction } from "@/lib/types";
import { TxCategories, TxDayList } from "./tx-row";

// Операції по днях (найновіші вгорі). Торкнутися операції — змінити категорію, тип, нотатку.

/** Шаблони правил «Запам'ятати для схожих» рахуються на сервері (вони з модуля бази). */
export function rulePatterns(txs: FinTransaction[]): Record<string, string> {
  return Object.fromEntries(txs.map((t) => [t.id, rulePatternFrom(t.description)]));
}

/** Назви міток для підказок у формах. */
export async function tagNames(): Promise<string[]> {
  return (await listTags()).map((t) => t.name);
}

export async function TxDays({ txs, categories }: { txs: FinTransaction[]; categories: FinCategory[] }) {
  return (
    <TxCategories categories={categories} tags={await tagNames()}>
      <TxDayList txs={txs} patterns={rulePatterns(txs)} />
    </TxCategories>
  );
}
