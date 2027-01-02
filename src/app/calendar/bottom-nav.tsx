"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Сторінки календаря в нижньому меню. Більше трьох поруч із кнопкою додавання не вміститься. */
const PAGES = [
  { href: "/calendar", label: "Календар", icon: <path d="M4 9.5h16M8 3v4M16 3v4M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" /> },
  {
    href: "/calendar/someday",
    label: "Колись",
    icon: <path d="M8 15.5a4 4 0 0 1-.9-7.9 5 5 0 0 1 9.3-.6 4.3 4.3 0 0 1 .1 8.5ZM8.5 18.6a.6.6 0 1 0 0 .1M5.6 21a.3.3 0 1 0 0 .1" />,
  },
] satisfies { href: string; label: string; icon: ReactNode }[];

export type CalendarPage = "/calendar" | "/calendar/someday";

/** Скільки треба прокрутити в один бік, щоб меню відреагувало (щоб не смикалося від дрібних рухів). */
const STEP = 10;

/**
 * Плаваюче меню розділів. Прокрутка вниз згортає його в іконку поточного розділу, а кнопку додавання — у «+»;
 * прокрутка вгору або тап на іконку розгортає. Кнопка додавання живе на сторінках, тому стан передаємо їй
 * атрибутом data-compact на .cal (він же — контейнер прокрутки), решту робить CSS.
 */
export function BottomNav({ active }: { active: CalendarPage }) {
  const ref = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const scroller = ref.current?.closest<HTMLElement>(".cal");
    if (!scroller) return;
    let last = scroller.scrollTop;
    const onScroll = () => {
      const y = scroller.scrollTop;
      if (y <= STEP) {
        last = y;
        setCompact(false);
      } else if (Math.abs(y - last) >= STEP) {
        setCompact(y > last);
        last = y;
      }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      // Next тримає покинуту сторінку прихованою разом зі станом: повернулися — меню знову розгорнуте.
      setCompact(false);
    };
  }, []);

  useEffect(() => {
    ref.current?.closest(".cal")?.toggleAttribute("data-compact", compact);
  }, [compact]);

  return (
    <nav ref={ref} className="cal-nav" aria-label="Розділи календаря">
      {PAGES.map((p) => {
        const current = p.href === active;
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={current ? "page" : undefined}
            aria-label={current && compact ? `${p.label}: розгорнути меню` : p.label}
            onClick={(e) => {
              if (!current) return;
              e.preventDefault();
              setCompact(false);
            }}
          >
            <span className="cal-slide cal-nav-icon" aria-hidden>
              <span>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {p.icon}
                </svg>
              </span>
            </span>
            <span className="cal-slide cal-nav-label">
              <span>{p.label}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
