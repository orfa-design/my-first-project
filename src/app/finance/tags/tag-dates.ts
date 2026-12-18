import type { FinTag } from "@/lib/types";

const dm = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short", timeZone: "UTC" });
const dmy = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const d = (s: string) => new Date(`${s}T00:00:00Z`);

/** «3–10 бер. 2027», «3 бер. 2027» або, без дат, — дні першої й останньої операції. */
export function tagDates(t: Pick<FinTag, "start_date" | "end_date" | "first_date" | "last_date">): string {
  const from = t.start_date ?? t.first_date;
  const to = t.start_date ? (t.end_date ?? t.start_date) : t.last_date;
  if (!from) return "";
  if (!to || to === from) return dmy.format(d(from));
  return `${dm.format(d(from))} – ${dmy.format(d(to))}`;
}
