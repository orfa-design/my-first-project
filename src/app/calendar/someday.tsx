"use client";

import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { mapsUrl } from "@/lib/calendar";
import type { FormState } from "@/lib/form";
import type { CalSomeday, CalTag } from "@/lib/types";
import { addSomedayQuickAction, deleteSomedayAction, saveSomedayAction } from "./actions";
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
  const [editing, setEditing] = useState<CalSomeday | "new" | null>(null);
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
        <button type="button" className="cal-link" onClick={() => setEditing("new")}>
          Детальніше
        </button>
      </form>
      {scheduling && <EventSheet today={today} tags={tags} from={scheduling} onClose={() => setScheduling(null)} />}
      {editing && <SomedaySheet tags={tags} item={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function SomedaySheet({ tags, item, onClose }: { tags: CalTag[]; item?: CalSomeday; onClose: () => void }) {
  const [tag, setTag] = useState(item?.tag ?? "");
  const [state, action, pending] = useActionState<FormState, FormData>(saveSomedayAction.bind(null, item?.id ?? null), {});
  const submitted = useRef(false);

  useEffect(() => {
    if (pending) {
      submitted.current = true;
      return;
    }
    if (submitted.current && !state.error) {
      submitted.current = false;
      onClose();
    }
  }, [pending, state, onClose]);

  return (
    <div className="cal-sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form action={action} className="cal-sheet">
        <div className="cal-sheet-head">
          <h2>{item ? "Редагувати" : "Колись хочу…"}</h2>
          <button type="button" className="cal-x" onClick={onClose} aria-label="Закрити">
            ×
          </button>
        </div>
        <label className="cal-field">
          <span>Що</span>
          <input name="title" required autoComplete="off" defaultValue={item?.title} placeholder="Серіал, заклад, поїздка…" />
        </label>
        <div className="cal-field">
          <span>Мітка (необов&apos;язково)</span>
          <input name="tag" value={tag} onChange={(e) => setTag(e.target.value)} autoComplete="off" maxLength={40} />
          {tags.length > 0 && (
            <div className="cal-tagchips">
              {tags.map((t) => (
                <button
                  type="button"
                  key={t.id}
                  className={tag.trim().toLowerCase() === t.name.toLowerCase() ? "on" : ""}
                  onClick={() => setTag(tag.trim().toLowerCase() === t.name.toLowerCase() ? "" : t.name)}
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <label className="cal-field">
          <span>Місце</span>
          <input name="place" autoComplete="off" defaultValue={item?.place ?? ""} />
        </label>
        <label className="cal-check">
          <input type="checkbox" name="place_no_map" defaultChecked={item?.place_no_map} />
          Без посилання на мапу
        </label>
        <label className="cal-field">
          <span>Посилання</span>
          <input name="url" type="url" inputMode="url" placeholder="https://…" autoComplete="off" defaultValue={item?.url ?? ""} />
        </label>
        <label className="cal-field">
          <span>Нотатка</span>
          <textarea name="note" rows={2} defaultValue={item?.note ?? ""} />
        </label>
        <div className="cal-sheet-foot">
          {state.error && <p className="cal-error">{state.error}</p>}
          <button className="cal-btn" disabled={pending}>
            {pending ? "Зберігаю…" : item ? "Зберегти" : "Додати"}
          </button>
        </div>
      </form>
    </div>
  );
}
