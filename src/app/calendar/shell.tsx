import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { calText, calTitle } from "./fonts";
import "./calendar.css";

/** Сторінки календаря в нижньому меню. Більше трьох поруч із кнопкою додавання не вміститься. */
const PAGES = [
  { href: "/calendar", label: "Календар" },
  { href: "/calendar/someday", label: "Колись" },
] as const;

/** Спільна обгортка сторінок календаря: оформлення «Папір» і плаваюче нижнє меню зліва (справа — кнопка додавання). */
export function CalendarShell({ active, children }: { active: (typeof PAGES)[number]["href"]; children: ReactNode }) {
  return (
    <div className={`cal ${calTitle.variable} ${calText.variable}`}>
      <main className="cal-wrap">
        <Suspense fallback={<p className="cal-muted">Завантажую…</p>}>{children}</Suspense>
      </main>
      <nav className="cal-nav" aria-label="Розділи календаря">
        {PAGES.map((p) => (
          <Link key={p.href} href={p.href} aria-current={p.href === active ? "page" : undefined}>
            {p.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
