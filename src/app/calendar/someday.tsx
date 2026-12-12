"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { mapsUrl } from "@/lib/calendar";
import type { CalSomeday, CalTag } from "@/lib/types";
import { addSomedayQuickAction, deleteSomedayAction } from "./actions";
import { EventSheet } from "./add-event";

/** «Колись»: задуми без дати. Фільтр за міткою, швидке додавання, «Призначити дату» → подія. */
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
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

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
      {shown.length > 0 && (
        <ul className="cal-someday">
          {shown.map((i) => (
            <li key={i.id}>
              <details>
                <summary>
                  {i.tag && <span className="cal-who">{i.tag}</span>}
                  <span className="cal-someday-title">{i.title}</span>
                  <span className="cal-someday-chev" aria-hidden />
                </summary>
                <div className="cal-more">
                  {i.place && i.place_no_map && <p>📍 {i.place}</p>}
                  {i.place && !i.place_no_map && (
                    <a href={mapsUrl(i.place)} target="_blank" rel="noreferrer" className="cal-map">
                      📍 {i.place} <span>на мапі ↗</span>
                    </a>
                  )}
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
      <form
        className="cal-todo-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy.current) return;
          const form = e.currentTarget;
          const formData = new FormData(form);
          if (!String(formData.get("title") ?? "").trim()) return;
          busy.current = true;
          form.reset();
          startTransition(async () => {
            try {
              await addSomedayQuickAction(formData);
            } finally {
              busy.current = false;
            }
          });
        }}
      >
        <input name="title" placeholder="+ колись хочу…" aria-label="Нове «Колись»" autoComplete="off" required readOnly={pending} />
        <button className="cal-link" disabled={pending}>
          {pending ? "Додаю…" : "Додати"}
        </button>
      </form>
      {scheduling && <EventSheet today={today} tags={tags} from={scheduling} onClose={() => setScheduling(null)} />}
      {editing && <EventSheet today={today} tags={tags} from={editing} startLater onClose={() => setEditing(null)} />}
    </>
  );
}
