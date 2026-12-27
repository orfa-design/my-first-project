"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/lib/auth";
import {
  addItem,
  clearDone,
  copyList,
  createList,
  deleteGroup,
  deleteItem,
  deleteList,
  ensureGroup,
  renameGroup,
  renameItem,
  restoreItem,
  setItemDone,
  updateList,
} from "@/lib/data/lists";
import type { CalListItem } from "@/lib/types";

// Дії над списками (to-do). Порожній текст ігнорується.

const clean = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

async function done<T>(p: Promise<T>): Promise<T> {
  const r = await p;
  refresh();
  return r;
}

/** Новий список; повертає його id, щоб одразу відкрити. */
export async function createListAction(formData: FormData): Promise<string | null> {
  await requireSession();
  const title = clean(formData.get("title"));
  if (!title) return null;
  return (await done(createList({ title }))).id;
}

export async function saveListAction(id: string, formData: FormData): Promise<void> {
  await requireSession();
  const title = clean(formData.get("title"));
  const event = clean(formData.get("event_id"));
  await done(updateList(id, { ...(title ? { title } : {}), event_id: event || null }));
}

export async function copyListAction(id: string): Promise<string | null> {
  await requireSession();
  return (await done(copyList(id)))?.id ?? null;
}

export async function deleteListAction(id: string): Promise<void> {
  await requireSession();
  await done(deleteList(id));
}

export async function clearDoneAction(id: string): Promise<void> {
  await requireSession();
  await done(clearDone(id));
}

/** Нова група; повертає її id, щоб одразу додавати пункти саме в неї. */
export async function addGroupAction(listId: string, formData: FormData): Promise<string | null> {
  await requireSession();
  const title = clean(formData.get("title"));
  if (!title) return null;
  return (await done(ensureGroup(listId, title))).id;
}

export async function renameGroupAction(id: string, title: string): Promise<void> {
  await requireSession();
  if (title.trim()) await done(renameGroup(id, title.trim()));
}

export async function deleteGroupAction(id: string): Promise<void> {
  await requireSession();
  await done(deleteGroup(id));
}

export async function addItemAction(listId: string, groupId: string | null, formData: FormData): Promise<void> {
  await requireSession();
  const title = clean(formData.get("title"));
  if (title) await done(addItem(listId, title, groupId));
}

export async function toggleItemAction(id: string, isDone: boolean): Promise<void> {
  await requireSession();
  await done(setItemDone(id, isDone));
}

export async function renameItemAction(id: string, title: string): Promise<void> {
  await requireSession();
  if (title.trim()) await done(renameItem(id, title.trim()));
}

export async function deleteItemAction(id: string): Promise<void> {
  await requireSession();
  await done(deleteItem(id));
}

/** «Повернути» після видалення. */
export async function restoreItemAction(item: CalListItem): Promise<void> {
  await requireSession();
  await done(restoreItem(item));
}
