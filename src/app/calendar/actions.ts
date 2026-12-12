"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/lib/auth";
import {
  addSomeday,
  deleteSomeday,
  updateSomeday,
  addTodo,
  createEvent,
  deleteCycle,
  endCycle,
  startCycle,
  updateEvent,
  updateTodo,
  deleteEvent,
  deleteTodo,
  removePoster,
  setPoster,
  setTodoDone,
  skipOccurrence,
  unskipOccurrence,
} from "@/lib/data/calendar";
import type { FormState } from "@/lib/form";
import { calEventInput, calSomedayInput, calTodoInput, firstIssue } from "@/lib/schemas";
import { posterFromFile } from "./poster-file";

const str = (formData: FormData, key: string) => {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
};

/** Подія з форми: додати (id = null) або зберегти зміни. Порожні поля очищаються. */
export async function saveEventAction(id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  // «Дату призначу пізніше»: запис іде в «Колись» (або там і лишається), подія не створюється.
  if (formData.get("later") === "on") {
    if (!id) return saveSomeday(str(formData, "someday_id") || null, _prev, formData);
    // Наявна подія без дати: стає записом «Колись», з календаря зникає.
    const result = await saveSomeday(null, _prev, formData);
    if (!result.error) {
      await deleteEvent(id);
      refresh();
    }
    return result;
  }
  const repeats = formData.get("repeats") === "on";
  const multiday = !repeats && formData.get("multiday") === "on";
  const hm = (h: string, m: string) => (str(formData, h) ? `${str(formData, h)}:${str(formData, m) || "00"}` : "");
  const parsed = calEventInput.safeParse({
    title: str(formData, "title"),
    tag: str(formData, "tag"),
    date: str(formData, "date"),
    // Година й хвилини — окремими списками; без години — подія на весь день.
    time: str(formData, "hour") ? `${str(formData, "hour")}:${str(formData, "minute") || "00"}` : "",
    place: str(formData, "place"),
    place_no_map: formData.get("place_no_map") === "on",
    note: str(formData, "note"),
    url: str(formData, "url"),
    weekdays: repeats ? formData.getAll("weekdays").map(Number) : null,
    repeat_until: repeats ? str(formData, "repeat_until") : "",
    end_date: multiday ? str(formData, "end_date") : "",
    end_time: multiday ? hm("end_hour", "end_minute") : "",
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  if (repeats && !parsed.data.weekdays) return { error: "Оберіть дні тижня, у які подія повторюється" };
  if (multiday && !parsed.data.end_date) return { error: "Вкажіть, до якої дати триває подія" };

  const poster = await posterFromFile(formData.get("poster"));
  if (poster && "error" in poster) return { error: poster.error };

  // Усі поля форми — явно, щоб очищене поле справді очищалося (а не лишалося старе значення).
  const data = {
    ...parsed.data,
    tag: parsed.data.tag ?? null,
    time: parsed.data.time ?? null,
    place: parsed.data.place ?? null,
    note: parsed.data.note ?? null,
    url: parsed.data.url ?? null,
    weekdays: parsed.data.weekdays ?? null,
    repeat_until: parsed.data.repeat_until ?? null,
    end_date: parsed.data.end_date ?? null,
    end_time: parsed.data.end_time ?? null,
  };
  const event = id ? await updateEvent(id, data) : await createEvent(data);
  if (!event) return { error: "Подію не знайдено" };
  // Подія створена з «Колись»: задум став подією і зі списку зникає.
  const somedayId = str(formData, "someday_id");
  if (somedayId && !id) await deleteSomeday(somedayId);
  if (poster) await setPoster(event.id, poster.mime, poster.data);
  refresh();
  return {};
}

export async function deleteEventAction(id: string): Promise<void> {
  await requireSession();
  await deleteEvent(id);
  refresh();
}

export async function skipOccurrenceAction(id: string, date: string): Promise<void> {
  await requireSession();
  await skipOccurrence(id, date);
  refresh();
}

export async function unskipOccurrenceAction(id: string, date: string): Promise<void> {
  await requireSession();
  await unskipOccurrence(id, date);
  refresh();
}

export async function setPosterAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const poster = await posterFromFile(formData.get("poster"));
  if (!poster) return { error: "Оберіть картинку" };
  if ("error" in poster) return { error: poster.error };
  await setPoster(id, poster.mime, poster.data);
  refresh();
  return {};
}

export async function removePosterAction(id: string): Promise<void> {
  await requireSession();
  await removePoster(id);
  refresh();
}

export async function addTodoAction(formData: FormData): Promise<void> {
  await requireSession();
  const parsed = calTodoInput.safeParse({ title: str(formData, "title") });
  if (!parsed.success) return;
  await addTodo(parsed.data.title);
  refresh();
}

export async function toggleTodoAction(id: string, done: boolean): Promise<void> {
  await requireSession();
  await setTodoDone(id, done);
  refresh();
}

export async function updateTodoAction(id: string, formData: FormData): Promise<void> {
  await requireSession();
  const parsed = calTodoInput.safeParse({ title: str(formData, "title") });
  if (!parsed.success) return;
  await updateTodo(id, parsed.data.title);
  refresh();
}

export async function deleteTodoAction(id: string): Promise<void> {
  await requireSession();
  await deleteTodo(id);
  refresh();
}

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function startCycleAction(formData: FormData): Promise<void> {
  await requireSession();
  const date = str(formData, "date");
  if (!isDate(date)) return;
  await startCycle(date);
  refresh();
}

export async function endCycleAction(id: string, formData: FormData): Promise<void> {
  await requireSession();
  const date = str(formData, "date");
  if (!isDate(date)) return;
  await endCycle(date, id);
  refresh();
}

export async function deleteCycleAction(id: string): Promise<void> {
  await requireSession();
  await deleteCycle(id);
  refresh();
}

/** Запис «Колись» із форми події (позначка «дату призначу пізніше»): додати (id = null) або зберегти зміни. */
async function saveSomeday(id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const parsed = calSomedayInput.safeParse({
    title: str(formData, "title"),
    tag: str(formData, "tag"),
    place: str(formData, "place"),
    place_no_map: formData.get("place_no_map") === "on",
    url: str(formData, "url"),
    note: str(formData, "note"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const data = {
    ...parsed.data,
    tag: parsed.data.tag ?? null,
    place: parsed.data.place ?? null,
    url: parsed.data.url ?? null,
    note: parsed.data.note ?? null,
  };
  const item = id ? await updateSomeday(id, data) : await addSomeday(data);
  if (!item) return { error: "Запис не знайдено" };
  refresh();
  return {};
}

/** Швидке додавання «Колись» одним рядком. */
export async function addSomedayQuickAction(formData: FormData): Promise<void> {
  await requireSession();
  const parsed = calSomedayInput.safeParse({ title: str(formData, "title") });
  if (!parsed.success) return;
  await addSomeday(parsed.data);
  refresh();
}

export async function deleteSomedayAction(id: string): Promise<void> {
  await requireSession();
  await deleteSomeday(id);
  refresh();
}
