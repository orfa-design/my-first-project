"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { mapsUrl } from "@/lib/calendar";
import type { CalSomeday, CalTag } from "@/lib/types";
import { deleteSomedayAction } from "./actions";
import { EventSheet } from "./add-event";

/** «Колись»: задуми без дати. Фільтр за міткою, «+ Ідея», «Призначити дату» → подія. */
export function SomedayList({
  items,
  tags,
  today,
  notes,
}: {
  items: CalSomeday[];
  tags: CalTag[];
  today: string;
  /** Нотатки, вже відрендерені на сервері (проста розмітка Markdown). */
  notes: Record<string, ReactNode>;
}) {
  const [filter, setFilter] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<CalSomeday | null>(null);
  const [editing, setEditing] = useState<CalSomeday | null>(null);
  const [adding, setAdding] = useState(false);
  // Кому щойно призначали дату: якщо запис зник зі списку — він уже в календарі, і про це варто сказати.
  const [last, setLast] = useState<CalSomeday | null>(null);
  // Next тримає покинуту сторінку прихованою разом зі станом — прибираємо повідомлення, коли з неї йдуть.
  useEffect(() => () => setLast(null), []);
  const moved = last && !items.some((i) => i.id === last.id) ? last : null;

  const used = [...new Set(items.map((i) => i.tag).filter((t): t is string => Boolean(t)))];
  const active = filter && used.includes(filter) ? filter : null;
  const shown = active ? items.filter((i) => i.tag === active) : items;

  return (
    <>
      {used.length > 0 && (
        <div className="cal-tagchips cal-someday-filter">
          {used.map((t) => (
            <button type="button" key={t} className={active === t ? "on" : ""} onClick={() => setFilter(active === t ? null : t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {moved && (
        <p className="cal-moved" role="status">
          «{moved.title}» — уже в <Link href="/calendar">календарі</Link>
        </p>
      )}
      {shown.length > 0 && (
        <ul className="cal-someday cal-day">
          {shown.map((i) => (
            <li key={i.id}>
              <details>
                <summary>
                  {i.tag && !active && <span className="cal-who">{i.tag}</span>}
                  <span className="cal-someday-title">{i.title}</span>
                  <span className="cal-someday-chev" aria-hidden />
                  {/* Адресу видно одразу, не розгортаючи. */}
                  {i.place && i.place_no_map && <span className="cal-someday-place">📍 {i.place}</span>}
                  {i.place && !i.place_no_map && (
                    // Посилання — лише сам текст: тап праворуч від нього розгортає запис.
                    <span className="cal-someday-place">
                      <a href={mapsUrl(i.place)} target="_blank" rel="noreferrer" className="cal-map">
                        📍 {i.place} <span>на мапі ↗</span>
                      </a>
                    </span>
                  )}
                </summary>
                <div className="cal-more">
                  {notes[i.id]}
                  {i.url && (
                    <a href={i.url} target="_blank" rel="noreferrer" className="cal-url">
                      Посилання ↗
                    </a>
                  )}
                  <div className="cal-actions">
                    <button type="button" className="cal-btn cal-btn-small" onClick={() => setScheduling(i)}>
                      📅 Призначити дату
                    </button>
                    <button type="button" className="cal-link" onClick={() => setEditing(i)}>
                      Редагувати
                    </button>
                    <form
                      action={deleteSomedayAction.bind(null, i.id)}
                      onSubmit={(e) => {
                        if (!window.confirm(`Видалити «${i.title}»?`)) e.preventDefault();
                        else setLast(null);
                      }}
                    >
                      <button className="cal-link danger">Видалити</button>
                    </form>
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      {items.length === 0 && <p className="cal-muted">Поки порожньо. Сюди — місця, серіали й поїздки, на які ще немає дати.</p>}
      <button type="button" className="cal-fab" onClick={() => setAdding(true)} aria-label="Додати ідею">
        <span className="cal-fab-plus" aria-hidden>+</span>
        <span className="cal-slide cal-fab-label">
          <span>Ідея</span>
        </span>
      </button>
      {adding && <EventSheet today={today} tags={tags} startLater defaultTag={active ?? ""} onClose={() => setAdding(false)} />}
      {scheduling && (
        <EventSheet
          today={today}
          tags={tags}
          from={scheduling}
          onClose={() => {
            setLast(scheduling);
            setScheduling(null);
          }}
        />
      )}
      {editing && <EventSheet today={today} tags={tags} from={editing} startLater onClose={() => setEditing(null)} />}
    </>
  );
}
