"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { WEEKDAY_OPTIONS } from "@/lib/calendar";
import type { FormState } from "@/lib/form";
import type { CalEvent, CalSomeday, CalTag } from "@/lib/types";
import { saveEventAction } from "./actions";
import { shrinkInputFile } from "./shrink-image";

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

/** Кнопка «+ Подія» і форма, що виїжджає знизу екрана. */
export function AddEvent({ today, tags }: { today: string; tags: CalTag[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="cal-fab" onClick={() => setOpen(true)} aria-label="Додати подію">
        <span className="cal-fab-plus" aria-hidden>+</span>
        <span className="cal-slide cal-fab-label">
          <span>Подія</span>
        </span>
      </button>
      {open && <EventSheet today={today} tags={tags} onClose={() => setOpen(false)} />}
    </>
  );
}

/** «Редагувати» в розгорнутій події — та сама форма, заповнена. */
export function EditEvent({ event, today, tags }: { event: CalEvent; today: string; tags: CalTag[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="cal-link" onClick={() => setOpen(true)}>
        Редагувати
      </button>
      {open && <EventSheet today={today} tags={tags} event={event} onClose={() => setOpen(false)} />}
    </>
  );
}

export function EventSheet({
  today,
  tags,
  event,
  from,
  startLater = false,
  defaultTag = "",
  onClose,
}: {
  today: string;
  tags: CalTag[];
  event?: CalEvent;
  /** Запис «Колись»: заповнює форму; зберегти з датою — стане подією, без дати — лишиться в «Колись». */
  from?: CalSomeday;
  /** Відкрити з позначкою «дату призначу пізніше» (редагування запису «Колись»). */
  startLater?: boolean;
  /** Мітка нового запису (наприклад, обраний фільтр у «Колись»). */
  defaultTag?: string;
  onClose: () => void;
}) {
  const [tag, setTag] = useState(event?.tag ?? from?.tag ?? defaultTag);
  const [later, setLater] = useState(startLater);
  const [repeats, setRepeats] = useState(Boolean(event?.weekdays));
  const [multiday, setMultiday] = useState(Boolean(event?.end_date));
  const [endHour, endMinute] = event?.end_time ? event.end_time.split(":") : ["", "00"];
  const [posterName, setPosterName] = useState("");
  const [state, action, pending] = useActionState<FormState, FormData>(saveEventAction.bind(null, event?.id ?? null), {});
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

  const [hour, minute] = event?.time ? event.time.split(":") : ["", "00"];
  // Хвилини, задані через чат, можуть бути не кратні 5 — тоді додаємо їх у список.
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort();

  return (
    <div className="cal-sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form action={action} className="cal-sheet">
        <div className="cal-sheet-head">
          <h2>{event && !later ? "Редагувати подію" : later ? "Колись хочу…" : from ? "Призначити дату" : "Нова подія"}</h2>
          {from && <input type="hidden" name="someday_id" value={from.id} />}
          <button type="button" className="cal-x" onClick={onClose} aria-label="Закрити">
            ×
          </button>
        </div>
        {event?.weekdays && <p className="cal-hint cal-hint-top">Зміни застосуються до всіх повторень.</p>}

        <label className="cal-field">
          <span>Що</span>
          <input name="title" required placeholder={later ? "Кав'ярня, серіал, поїздка…" : "Танці, кіно, лікар…"} autoComplete="off" defaultValue={event?.title ?? from?.title} />
        </label>
        <div className="cal-field">
          <span>Мітка (необов&apos;язково)</span>
          <input name="tag" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Подія, Ідея, ім'я…" autoComplete="off" maxLength={40} />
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
        {/* Регулярну подію в «Колись» не переносимо: незрозуміло, що робити з повтореннями. */}
        {!event?.weekdays && (
          <label className="cal-check cal-later">
            <input type="checkbox" name="later" checked={later} onChange={(e) => setLater(e.target.checked)} />
            {event ? "Прибрати дату — перенести в «💭 Колись»" : "Дату призначу пізніше — покласти в «💭 Колись»"}
          </label>
        )}
        {event && later && <p className="cal-hint cal-hint-top">Подія зникне з календаря{event.has_poster ? ", зображення не збережеться" : ""}.</p>}
        {!later && (
          <>
        <div className="cal-row">
          <label className="cal-field">
            <span>{repeats ? "Починаючи з" : "Дата"}</span>
            <input name="date" type="date" required defaultValue={event?.date ?? today} />
          </label>
          {/* Два списки замість поля часу: воно на телефоні з англійським регіоном показує AM/PM. */}
          <div className="cal-field">
            <span>Час</span>
            <div className="cal-time">
              <select name="hour" aria-label="Година" defaultValue={hour}>
                <option value="">—</option>
                {HOURS.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
              <b>:</b>
              <select name="minute" aria-label="Хвилини" defaultValue={minute}>
                {minutes.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <p className="cal-hint">Без часу — подія на весь день.</p>

        <label className="cal-check">
          <input
            type="checkbox"
            name="multiday"
            checked={multiday}
            onChange={(e) => {
              setMultiday(e.target.checked);
              if (e.target.checked) setRepeats(false);
            }}
          />
          На кілька днів (поїздка, відпустка)
        </label>
        {multiday && (
          <div className="cal-row">
            <label className="cal-field">
              <span>До якої дати</span>
              <input name="end_date" type="date" required defaultValue={event?.end_date ?? ""} />
            </label>
            <div className="cal-field">
              <span>Час завершення</span>
              <div className="cal-time">
                <select name="end_hour" aria-label="Година завершення" defaultValue={endHour}>
                  <option value="">—</option>
                  {HOURS.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
                <b>:</b>
                <select name="end_minute" aria-label="Хвилини завершення" defaultValue={endMinute}>
                  {(MINUTES.includes(endMinute) ? MINUTES : [...MINUTES, endMinute].sort()).map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        <label className="cal-check">
          <input
            type="checkbox"
            name="repeats"
            checked={repeats}
            onChange={(e) => {
              setRepeats(e.target.checked);
              if (e.target.checked) setMultiday(false);
            }}
          />
          Повторюється щотижня
        </label>
        {repeats && (
          <>
            <div className="cal-days">
              {WEEKDAY_OPTIONS.map((d) => (
                <label key={d.value}>
                  <input type="checkbox" name="weekdays" value={d.value} defaultChecked={event?.weekdays?.includes(d.value)} />
                  <span>{d.label}</span>
                </label>
              ))}
            </div>
            <label className="cal-field">
              <span>До якої дати (порожньо — безстроково)</span>
              <input name="repeat_until" type="date" defaultValue={event?.repeat_until ?? ""} />
            </label>
          </>
        )}
          </>
        )}

        <label className="cal-field">
          <span>Місце</span>
          <input name="place" autoComplete="off" defaultValue={event?.place ?? from?.place ?? ""} />
        </label>
        <label className="cal-check cal-check-small">
          <input type="checkbox" name="place_no_map" defaultChecked={event?.place_no_map ?? from?.place_no_map} />
          Без посилання на мапу (це не адреса: «на кухні», «вдома»)
        </label>
        <label className="cal-field">
          <span>Посилання (квитки, сторінка події)</span>
          <input name="url" type="url" inputMode="url" placeholder="https://…" autoComplete="off" defaultValue={event?.url ?? from?.url ?? ""} />
        </label>
        <label className="cal-field">
          <span>Нотатка</span>
          <textarea name="note" rows={2} defaultValue={event?.note ?? from?.note ?? ""} />
        </label>
        {!later && (
        <div className="cal-field">
          <span>Зображення</span>
          <label className="cal-file">
            <input
              name="poster"
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const input = e.currentTarget;
                await shrinkInputFile(input);
                setPosterName(input.files?.[0]?.name ?? "");
              }}
            />
            {posterName ? `🖼 ${posterName}` : event?.has_poster ? "Замінити зображення" : "Обрати фото"}
          </label>
        </div>
        )}

        {/* Кнопка прилипає до нижнього краю форми: її видно, скільки б не прокрутили. */}
        <div className="cal-sheet-foot">
          {state.error && <p className="cal-error">{state.error}</p>}
          <button className="cal-btn" disabled={pending}>
            {pending ? "Зберігаю…" : event && later ? "Перенести в «Колись»" : event ? "Зберегти" : later ? (from ? "Зберегти" : "Додати в «Колись»") : from ? "Поставити в календар" : "Додати"}
          </button>
        </div>
      </form>
    </div>
  );
}
