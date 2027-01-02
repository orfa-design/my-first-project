import { Suspense, type ReactNode } from "react";
import { BottomNav, type CalendarPage } from "./bottom-nav";
import { calText, calTitle } from "./fonts";
import "./calendar.css";

/** Спільна обгортка сторінок календаря: оформлення «Папір» і плаваюче нижнє меню зліва (справа — кнопка додавання). */
export function CalendarShell({ active, children }: { active: CalendarPage; children: ReactNode }) {
  return (
    <div className={`cal ${calTitle.variable} ${calText.variable}`}>
      <main className="cal-wrap">
        <Suspense fallback={<p className="cal-muted">Завантажую…</p>}>{children}</Suspense>
      </main>
      <BottomNav active={active} />
    </div>
  );
}
