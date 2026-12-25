"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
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
  const active = kit.lists.filter((l) => !isArchived(l, kit.events));
  const archived = kit.lists.filter((l) => isArchived(l, kit.events));
  const open = kit.lists.find((l) => l.id === openId);

  return (
    <section className="cal-sec cal-todos cal-lists">
      <h2>Списки</h2>
      <div className="cal-cards">
        {active.map((l) => (
          <ListCard key={l.id} list={l} kit={kit} onOpen={() => setOpenId(l.id)} />
        ))}
      </div>
      <NewList onCreated={setOpenId} />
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
      <input name="title" placeholder="+ новий список" aria-label="Новий список" autoComplete="off" required readOnly={pending} />
      <button className="cal-link" disabled={pending}>
        {pending ? "Створюю…" : "Створити"}
      </button>
    </form>
  );
}

/** Рядок додавання: поле одразу очищається, повторні натискання не дублюють пункт. */
function AddLine({ placeholder, label, onAdd }: { placeholder: string; label: string; onAdd: (formData: FormData) => Promise<void> }) {
  const [pending, start] = useTransition();
  const busy = useRef(false);
  return (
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
        start(async () => {
          try {
            await onAdd(formData);
          } finally {
            busy.current = false;
          }
        });
      }}
    >
      <input name="title" placeholder={placeholder} aria-label={label} autoComplete="off" required />
      <button className="cal-link" disabled={pending}>
        {pending ? "Додаю…" : "Додати"}
      </button>
    </form>
  );
}

function ListSheet({ list, kit, onClose, onOpen }: { list: CalList; kit: ListKit; onClose: () => void; onOpen: (id: string) => void }) {
  const [settings, setSettings] = useState(false);
  const event = kit.events.find((e) => e.id === list.event_id);
  const total = list.items.length;
  const doneN = doneCount(list);
  // Щоденний список: виконане раніше за сьогодні — у згорнутому «Виконані».
  const old = (i: CalListItem) => list.daily && Boolean(i.done_on && i.done_on !== kit.today);
  const loose = list.items.filter((i) => !i.group_id && !old(i));
  const oldDone = list.items.filter(old);
  const groups = list.groups
    .map((g) => {
      const items = list.items.filter((i) => i.group_id === g.id && !old(i));
      return { ...g, items, complete: items.length > 0 && items.every((i) => i.done_at) };
    })
    // Повністю виконані групи — вниз.
    .sort((a, b) => Number(a.complete) - Number(b.complete));

  return (
    <div className="cal-sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cal-sheet cal-list-sheet">
        <div className="cal-sheet-head">
          <h2>{list.title}</h2>
          <button type="button" className="cal-x" onClick={onClose} aria-label="Закрити">
            ×
          </button>
        </div>
        <p className="cal-muted cal-list-meta">
          {list.daily ? "Справи на кожен день" : `${doneN} з ${total}`}
          {event && ` · 🗓 ${event.title}, ${event.label}`}
          {" · "}
          <button type="button" className="cal-link" onClick={() => setSettings(!settings)}>
            {settings ? "Сховати налаштування" : "Налаштування"}
          </button>
        </p>

        {settings && <ListSettings list={list} kit={kit} doneN={doneN} onClose={onClose} onOpen={onOpen} />}

        <ul className="cal-list-items">
          {loose.map((i) => (
            <ItemRow key={i.id} item={i} />
          ))}
        </ul>
        <AddLine placeholder="+ пункт" label="Новий пункт" onAdd={(fd) => addItemAction(list.id, null, fd)} />

        {groups.map((g) => (
          <details key={g.id} className={`cal-group ${g.complete ? "complete" : ""}`} open={!g.complete}>
            <summary>
              <span className="cal-group-title">{g.title}</span>
              <span className="cal-group-count">
                {g.items.filter((i) => i.done_at).length}/{g.items.length}
              </span>
            </summary>
            <ul className="cal-list-items">
              {g.items.map((i) => (
                <ItemRow key={i.id} item={i} />
              ))}
            </ul>
            <AddLine placeholder={`+ у «${g.title}»`} label={`Новий пункт у групі ${g.title}`} onAdd={(fd) => addItemAction(list.id, g.id, fd)} />
            <GroupTools id={g.id} title={g.title} count={g.items.length} />
          </details>
        ))}

        <AddLine placeholder="+ група (Одяг, Документи…)" label="Нова група" onAdd={(fd) => addGroupAction(list.id, fd)} />

        {oldDone.length > 0 && (
          <details className="cal-group complete">
            <summary>
              <span className="cal-group-title">✓ Виконані</span>
              <span className="cal-group-count">{oldDone.length}</span>
            </summary>
            <ul className="cal-list-items">
              {oldDone.map((i) => (
                <ItemRow key={i.id} item={i} />
              ))}
            </ul>
          </details>
        )}
        <div className="cal-sheet-pad" />
      </div>
    </div>
  );
}

function ListSettings({ list, kit, doneN, onClose, onOpen }: { list: CalList; kit: ListKit; doneN: number; onClose: () => void; onOpen: (id: string) => void }) {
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
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  if (!open)
    return (
      <button type="button" className="cal-link muted cal-group-tools" onClick={() => setOpen(true)} aria-label={`Дії з групою ${title}`}>
        ⋯ група
      </button>
    );
  return (
    <div className="cal-actions cal-group-tools">
      <button
        type="button"
        className="cal-link"
        onClick={() => {
          const name = prompt("Нова назва групи", title);
          if (name && name.trim() && name !== title) start(() => renameGroupAction(id, name));
          setOpen(false);
        }}
      >
        Перейменувати
      </button>
      <button
        type="button"
        className="cal-link danger"
        onClick={() => confirm(count ? `Видалити групу «${title}» разом з ${count} пунктами?` : `Видалити групу «${title}»?`) && start(() => deleteGroupAction(id))}
      >
        Видалити групу
      </button>
      <button type="button" className="cal-link muted" onClick={() => setOpen(false)}>
        Скасувати
      </button>
    </div>
  );
}

/** Пункт: торкнутися — відмітити (одразу, не чекаючи сервера); «⋯» — змінити текст або видалити. */
function ItemRow({ item }: { item: CalListItem }) {
  const [editing, setEditing] = useState(false);
  const [done, setDone] = useOptimistic(Boolean(item.done_at));
  const [, start] = useTransition();

  if (editing)
    return (
      <li className="cal-todo-edit">
        <form
          action={(fd) =>
            start(async () => {
              await renameItemAction(item.id, String(fd.get("title") ?? ""));
              setEditing(false);
            })
          }
        >
          <input name="title" defaultValue={item.title} required autoFocus aria-label="Текст пункту" />
          <div className="cal-actions">
            <button className="cal-link">Зберегти</button>
            <button type="button" className="cal-link danger" onClick={() => confirm(`Видалити «${item.title}»?`) && start(() => deleteItemAction(item.id))}>
              Видалити
            </button>
            <button type="button" className="cal-link muted" onClick={() => setEditing(false)}>
              Скасувати
            </button>
          </div>
        </form>
      </li>
    );

  return (
    <li className={done ? "done" : ""}>
      <div className="cal-todo-row">
        <button
          type="button"
          className="cal-todo"
          aria-pressed={done}
          onClick={() =>
            start(async () => {
              setDone(!done);
              await toggleItemAction(item.id, !done);
            })
          }
        >
          <span className="cal-box">{done ? "✓" : ""}</span>
          <span>{item.title}</span>
        </button>
        <button type="button" className="cal-more-btn" onClick={() => setEditing(true)} aria-label="Змінити або видалити">
          ⋯
        </button>
      </div>
    </li>
  );
}
