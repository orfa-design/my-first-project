"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import type { CalList, CalListItem } from "@/lib/types";
import {
  addGroupAction,
  addItemAction,
  clearDoneAction,
  copyListAction,
  createListAction,
  deleteGroupAction,
  deleteItemAction,
  deleteListAction,
  renameGroupAction,
  renameItemAction,
  restoreItemAction,
  saveListAction,
  toggleItemAction,
} from "./list-actions";

/** Подія, до якої можна прив'язати список (і яку показуємо на картці). */
export type ListEvent = { id: string; title: string; date: string; label: string; past: boolean };
/** Списки й події для прив'язки — те, що потрібно будь-якому місцю, де відкривається список. */
export type ListKit = { lists: CalList[]; events: ListEvent[]; today: string };

const todoWord = (n: number) => {
  const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return n % 10 === 1 && n % 100 !== 11 ? "справа" : few ? "справи" : "справ";
};

const doneCount = (l: CalList) => l.items.filter((i) => i.done_at).length;

/** Список архівний, коли його подія вже минула. */
export const isArchived = (l: CalList, events: ListEvent[]) => Boolean(l.event_id && events.find((e) => e.id === l.event_id)?.past);

/** Секція «☑️ Списки»: компактні картки; список відкривається поверх сторінки. */
export function ListsSection({ kit }: { kit: ListKit }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [showArchive, setShowArchive] = useState(false);
  const [adding, setAdding] = useState(false);
  const active = kit.lists.filter((l) => !isArchived(l, kit.events));
  const archived = kit.lists.filter((l) => isArchived(l, kit.events));
  const open = kit.lists.find((l) => l.id === openId);

  return (
    <section className="cal-sec cal-todos cal-lists">
      <div className="cal-lists-head">
        <h2>Списки</h2>
        <button type="button" className="cal-plus" onClick={() => setAdding(!adding)} aria-label="Новий список" aria-expanded={adding}>
          {adding ? "×" : "+"}
        </button>
      </div>
      {adding && (
        <NewList
          onCreated={(id) => {
            setAdding(false);
            setOpenId(id);
          }}
        />
      )}
      <div className="cal-cards">
        {active.map((l) => (
          <ListCard key={l.id} list={l} kit={kit} onOpen={() => setOpenId(l.id)} />
        ))}
      </div>
      {archived.length > 0 && (
        <>
          <button type="button" className="cal-link muted cal-archive-toggle" onClick={() => setShowArchive(!showArchive)}>
            {showArchive ? "▾" : "▸"} Архів · {archived.length}
          </button>
          {showArchive && (
            <div className="cal-cards archived">
              {archived.map((l) => (
                <ListCard key={l.id} list={l} kit={kit} onOpen={() => setOpenId(l.id)} />
              ))}
            </div>
          )}
        </>
      )}
      {open && <ListSheet list={open} kit={kit} onClose={() => setOpenId(null)} onOpen={setOpenId} />}
    </section>
  );
}

function ListCard({ list, kit, onOpen }: { list: CalList; kit: ListKit; onOpen: () => void }) {
  const event = kit.events.find((e) => e.id === list.event_id);
  const visible = list.daily ? list.items.filter((i) => !i.done_on || i.done_on === kit.today) : list.items;
  const left = visible.filter((i) => !i.done_at).length;
  return (
    <button type="button" className="cal-card" onClick={onOpen}>
      <span className="cal-card-title">{list.title}</span>
      <span className="cal-card-meta">
        {list.daily ? (left ? `${left} ${todoWord(left)}` : "усе зроблено") : `${doneCount(list)}/${list.items.length}`}
        {event && ` · 🗓 ${event.label}`}
      </span>
    </button>
  );
}

/** Відкрити список з іншого місця (з розгорнутої події). */
export function ListOpener({ list, kit }: { list: CalList; kit: ListKit }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = kit.lists.find((l) => l.id === openId);
  return (
    <>
      <button type="button" className="cal-link" onClick={() => setOpenId(list.id)}>
        ☑️ {list.title} · {doneCount(list)}/{list.items.length}
      </button>
      {open && <ListSheet list={open} kit={kit} onClose={() => setOpenId(null)} onOpen={setOpenId} />}
    </>
  );
}

function NewList({ onCreated }: { onCreated: (id: string) => void }) {
  const [pending, start] = useTransition();
  return (
    <form
      className="cal-todo-add"
      action={(formData) =>
        start(async () => {
          const id = await createListAction(formData);
          if (id) onCreated(id);
        })
      }
    >
      <input name="title" placeholder="Назва списку" aria-label="Назва нового списку" autoComplete="off" required autoFocus readOnly={pending} />
      <button className="cal-link" disabled={pending}>
        {pending ? "Створюю…" : "Створити"}
      </button>
    </form>
  );
}

type Target = { id: string; title: string } | null;

/**
 * Єдиний рядок додавання внизу списку. Поле одразу очищається й лишається активним, щоб вписати кілька пунктів поспіль;
 * повторні натискання не дублюють пункт. target — група, у яку додаємо (null — просто в список).
 */
function AddBar({ listId, target, onReset, inputRef }: { listId: string; target: Target; onReset: () => void; inputRef: React.RefObject<HTMLInputElement | null> }) {
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const busy = useRef(false);
  return (
    <form
      className="cal-addbar"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy.current || !text.trim()) return;
        busy.current = true;
        const formData = new FormData();
        formData.set("title", text);
        setText("");
        inputRef.current?.focus();
        start(async () => {
          try {
            await addItemAction(listId, target?.id ?? null, formData);
          } finally {
            busy.current = false;
          }
        });
      }}
    >
      {target && (
        <button type="button" className="cal-addbar-target" onClick={onReset} aria-label={`Не додавати в групу ${target.title}`}>
          <span>{target.title}</span> ×
        </button>
      )}
      <input
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={target ? "Новий пункт" : "+ Додати пункт"}
        aria-label={target ? `Новий пункт у групі ${target.title}` : "Новий пункт"}
        autoComplete="off"
        enterKeyHint="done"
      />
      {text.trim() && (
        <button className="cal-link" disabled={pending} onPointerDown={(e) => e.preventDefault()}>
          Додати
        </button>
      )}
    </form>
  );
}

function ListSheet({ list, kit, onClose, onOpen }: { list: CalList; kit: ListKit; onClose: () => void; onOpen: (id: string) => void }) {
  const [settings, setSettings] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Видалення без запитання: пункт зникає одразу, кілька секунд його можна повернути.
  const [removed, setRemoved] = useState<CalListItem | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [, start] = useTransition();
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), 6000);
    return () => clearTimeout(t);
  }, [removed]);

  const unhide = (id: string) => setHidden((h) => h.filter((x) => x !== id));
  const remove = (item: CalListItem) => {
    setError("");
    setHidden((h) => [...h, item.id]);
    setRemoved(item);
    start(async () => {
      try {
        await deleteItemAction(item.id);
      } catch {
        unhide(item.id);
        setRemoved(null);
        setError("Не вдалося видалити. Спробуй ще раз.");
      }
    });
  };
  const restore = (item: CalListItem) => {
    setRemoved(null);
    start(async () => {
      try {
        await restoreItemAction(item);
        unhide(item.id);
      } catch {
        setError(`Не вдалося повернути «${item.title}».`);
      }
    });
  };

  const event = kit.events.find((e) => e.id === list.event_id);
  const items = list.items.filter((i) => !hidden.includes(i.id));
  const doneN = items.filter((i) => i.done_at).length;
  // Щоденний список: виконане раніше за сьогодні — у згорнутому «Виконані».
  const old = (i: CalListItem) => list.daily && Boolean(i.done_on && i.done_on !== kit.today);
  const loose = items.filter((i) => !i.group_id && !old(i));
  const oldDone = items.filter(old);
  const groups = list.groups
    .map((g) => {
      const own = items.filter((i) => i.group_id === g.id && !old(i));
      return { ...g, items: own, complete: own.length > 0 && own.every((i) => i.done_at) };
    })
    // Повністю виконані групи — вниз.
    .sort((a, b) => Number(a.complete) - Number(b.complete));
  const target = list.groups.find((g) => g.id === targetId) ?? null;

  const addTo = (groupId: string) => {
    setTargetId(groupId);
    inputRef.current?.focus();
  };

  return (
    <div className="cal-sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cal-sheet cal-list-sheet">
        <div className="cal-sheet-head">
          <h2>
            {list.title} {!list.daily && items.length > 0 && <small>{`${doneN}/${items.length}`}</small>}
          </h2>
          <button type="button" className="cal-x cal-list-menu" onClick={() => setSettings(!settings)} aria-label="Налаштування списку" aria-expanded={settings}>
            ⋯
          </button>
          <button type="button" className="cal-x" onClick={onClose} aria-label="Закрити">
            ×
          </button>
        </div>
        {event && (
          <p className="cal-muted cal-list-meta">
            🗓 {event.title}, {event.label}
          </p>
        )}

        {settings && (
          <ListSettings
            list={list}
            kit={kit}
            doneN={doneN}
            onClose={onClose}
            onOpen={onOpen}
            onGroupAdded={(id) => {
              setSettings(false);
              addTo(id);
            }}
          />
        )}

        {loose.length > 0 && <Items items={loose} onRemove={remove} />}

        {groups.map((g) => (
          // key з complete: щойно групу виконано — вона згортається, як і раніше.
          <Group key={`${g.id}:${g.complete}`} title={g.title} count={g.items.length ? `${g.items.filter((i) => i.done_at).length}/${g.items.length}` : ""} complete={g.complete} onAdd={() => addTo(g.id)}>
            <Items items={g.items} onRemove={remove} />
          </Group>
        ))}

        {oldDone.length > 0 && (
          <Group title="✓ Виконані" count={String(oldDone.length)} complete>
            <Items items={oldDone} onRemove={remove} />
          </Group>
        )}

        <div className="cal-sheet-foot">
          {removed && (
            <div className="cal-undo" role="status">
              <span>Видалено «{removed.title}»</span>
              <button type="button" className="cal-link" onClick={() => restore(removed)}>
                Повернути
              </button>
            </div>
          )}
          {error && (
            <p className="cal-error" role="alert">
              {error}
            </p>
          )}
          <AddBar listId={list.id} target={target} onReset={() => setTargetId(null)} inputRef={inputRef} />
        </div>
      </div>
    </div>
  );
}

function Items({ items, onRemove }: { items: CalListItem[]; onRemove: (item: CalListItem) => void }) {
  return (
    <ul className="cal-list-items">
      {items.map((i) => (
        <ItemRow key={i.id} item={i} onRemove={() => onRemove(i)} />
      ))}
    </ul>
  );
}

/** Група: тап на назву згортає, «+» — додати пункт саме сюди. */
function Group({ title, count, complete, onAdd, children }: { title: string; count: string; complete: boolean; onAdd?: () => void; children: React.ReactNode }) {
  const [open, setOpen] = useState(!complete);
  return (
    <section className={`cal-group ${complete ? "complete" : ""}`}>
      <div className="cal-group-head">
        <button type="button" className="cal-group-title" onClick={() => setOpen(!open)} aria-expanded={open}>
          {title} <small>{count}</small>
        </button>
        {onAdd && (
          <button
            type="button"
            className="cal-plus"
            onClick={() => {
              setOpen(true);
              onAdd();
            }}
            aria-label={`Додати пункт у групу ${title}`}
          >
            +
          </button>
        )}
      </div>
      {open && children}
    </section>
  );
}

type SettingsProps = { list: CalList; kit: ListKit; doneN: number; onClose: () => void; onOpen: (id: string) => void; onGroupAdded: (id: string) => void };

/** Усе рідкісне за «⋯»: назва, подія, групи, копія, видалення. */
function ListSettings({ list, kit, doneN, onClose, onOpen, onGroupAdded }: SettingsProps) {
  const [pending, start] = useTransition();
  const options = kit.events.filter((e) => !e.past || e.id === list.event_id);
  return (
    <div className="cal-list-settings">
      <form action={(fd) => start(() => saveListAction(list.id, fd))} className="cal-list-settings-form">
        <label className="cal-field">
          <span>Назва</span>
          <input name="title" defaultValue={list.title} required autoComplete="off" />
        </label>
        {!list.daily && (
          <label className="cal-field">
            <span>Прив&apos;язати до події</span>
            <select name="event_id" defaultValue={list.event_id ?? ""}>
              <option value="">— без події —</option>
              {options.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label} — {e.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="cal-btn cal-btn-small" disabled={pending}>
          {pending ? "Зберігаю…" : "Зберегти"}
        </button>
      </form>
      <div className="cal-list-settings-groups">
        <span className="cal-muted">Групи</span>
        {list.groups.map((g) => (
          <GroupTools key={g.id} id={g.id} title={g.title} count={list.items.filter((i) => i.group_id === g.id).length} />
        ))}
        <form
          className="cal-todo-add"
          action={(fd) =>
            start(async () => {
              const id = await addGroupAction(list.id, fd);
              if (id) onGroupAdded(id);
            })
          }
        >
          <input name="title" placeholder="Нова група: Одяг, Документи…" aria-label="Нова група" autoComplete="off" required readOnly={pending} />
          <button className="cal-link" disabled={pending}>
            Додати
          </button>
        </form>
      </div>
      <div className="cal-actions">
        <button
          type="button"
          className="cal-link"
          onClick={() =>
            start(async () => {
              const id = await copyListAction(list.id);
              if (id) onOpen(id);
            })
          }
        >
          Зробити копію
        </button>
        {doneN > 0 && (
          <button
            type="button"
            className="cal-link"
            onClick={() => confirm(`Видалити ${doneN} виконаних пунктів?`) && start(() => clearDoneAction(list.id))}
          >
            Очистити виконані
          </button>
        )}
        {!list.daily && (
          <button
            type="button"
            className="cal-link danger"
            onClick={() =>
              confirm(`Видалити список «${list.title}» з усіма пунктами?`) &&
              start(async () => {
                await deleteListAction(list.id);
                onClose();
              })
            }
          >
            Видалити список
          </button>
        )}
      </div>
    </div>
  );
}

function GroupTools({ id, title, count }: { id: string; title: string; count: number }) {
  const [, start] = useTransition();
  return (
    <div className="cal-group-tools">
      <span>{title}</span>
      <button
        type="button"
        className="cal-link"
        onClick={() => {
          const name = prompt("Нова назва групи", title);
          if (name && name.trim() && name !== title) start(() => renameGroupAction(id, name));
        }}
      >
        Перейменувати
      </button>
      <button
        type="button"
        className="cal-link danger"
        onClick={() => confirm(count ? `Видалити групу «${title}» разом з ${count} пунктами?` : `Видалити групу «${title}»?`) && start(() => deleteGroupAction(id))}
      >
        Видалити
      </button>
    </div>
  );
}

/** Пункт: квадратик — відмітити (одразу, не чекаючи сервера); текст — редагувати на місці, збереження саме. */
function ItemRow({ item, onRemove }: { item: CalListItem; onRemove: () => void }) {
  const [editing, setEditing] = useState(false);
  const [done, setDone] = useOptimistic(Boolean(item.done_at));
  const [title, setTitle] = useOptimistic(item.title);
  const [, start] = useTransition();
  const cancelled = useRef(false);

  const save = (value: string) => {
    setEditing(false);
    const next = value.trim();
    // Порожній текст — не видалення: лишається, як було.
    if (cancelled.current || !next || next === title) return;
    start(async () => {
      setTitle(next);
      await renameItemAction(item.id, next);
    });
  };

  return (
    <li className={`cal-item ${done ? "done" : ""}`}>
      <button
        type="button"
        className="cal-item-check"
        aria-pressed={done}
        aria-label={`Виконано: ${title}`}
        onClick={() =>
          start(async () => {
            setDone(!done);
            await toggleItemAction(item.id, !done);
          })
        }
      >
        <span className="cal-box">{done ? "✓" : ""}</span>
      </button>
      {editing ? (
        <>
          <textarea
            className="cal-item-text"
            defaultValue={title}
            rows={1}
            autoFocus
            aria-label="Текст пункту"
            enterKeyHint="done"
            ref={fitHeight}
            onInput={(e) => fitHeight(e.currentTarget)}
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
            onBlur={(e) => save(e.currentTarget.value.replace(/\s*\n\s*/g, " "))}
            onKeyDown={(e) => {
              if (e.key === "Escape") cancelled.current = true;
              if (e.key === "Enter" || e.key === "Escape") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
          />
          {/* preventDefault: інакше поле втратить фокус і кошик зникне раніше за натискання. */}
          <button type="button" className="cal-item-delete" onMouseDown={(e) => e.preventDefault()} onClick={onRemove} aria-label={`Видалити «${title}»`}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
            </svg>
          </button>
        </>
      ) : (
        <button
          type="button"
          className="cal-item-text"
          onClick={() => {
            cancelled.current = false;
            setEditing(true);
          }}
        >
          {title}
        </button>
      )}
    </li>
  );
}

/** Поле росте разом з текстом, щоб довгий пункт при редагуванні не обрізався. */
function fitHeight(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}
