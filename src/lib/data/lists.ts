import { db } from "../db";
import type { CalList, CalListGroup, CalListItem } from "../types";

// Списки (to-do): щоденні «Справи» і чек-листи з групами, за бажанням прив'язані до події.

// Колонки пункту (у кожному запиті однаково): done_on — день виконання за Києвом.

type ListRow = Omit<CalList, "groups" | "items">;

function assemble(lists: ListRow[], groups: CalListGroup[], items: CalListItem[]): CalList[] {
  return lists.map((l) => ({
    ...l,
    groups: groups.filter((g) => g.list_id === l.id),
    items: items.filter((i) => i.list_id === l.id),
  }));
}

/** Усі списки з групами й пунктами: спершу «Справи», далі за часом створення. */
export async function listLists(): Promise<CalList[]> {
  const sql = db();
  const [lists, groups, items] = await Promise.all([
    sql<ListRow[]>`select id, title, daily, event_id, created_at from cal_lists order by daily desc, created_at`,
    sql<CalListGroup[]>`select id, list_id, title, created_at from cal_list_groups order by created_at`,
    sql<CalListItem[]>`select id, list_id, group_id, title, done_at, (done_at at time zone 'Europe/Kyiv')::date as done_on, created_at from cal_list_items order by created_at`,
  ]);
  return assemble(lists, groups, items);
}

export async function getList(id: string): Promise<CalList | null> {
  const sql = db();
  const [list] = await sql<ListRow[]>`select id, title, daily, event_id, created_at from cal_lists where id = ${id}`;
  if (!list) return null;
  const [groups, items] = await Promise.all([
    sql<CalListGroup[]>`select id, list_id, title, created_at from cal_list_groups where list_id = ${id} order by created_at`,
    sql<CalListItem[]>`select id, list_id, group_id, title, done_at, (done_at at time zone 'Europe/Kyiv')::date as done_on, created_at from cal_list_items where list_id = ${id} order by created_at`,
  ]);
  return assemble([list], groups, items)[0];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Список за id або назвою (без регістру; спершу точний збіг, тоді частковий). */
export async function findList(ref: string): Promise<CalList | null> {
  if (UUID.test(ref)) return getList(ref);
  const sql = db();
  const [row] = await sql<{ id: string }[]>`
    select id from cal_lists where lower(title) = lower(${ref})
    union all
    select id from (select id from cal_lists where title ilike ${"%" + ref + "%"} order by created_at limit 1) p
    limit 1`;
  return row ? getList(row.id) : null;
}

/** Щоденний список «Справи» (створюється, якщо його ще нема). */
export async function dailyListId(): Promise<string> {
  const sql = db();
  const [row] = await sql<{ id: string }[]>`
    insert into cal_lists (title, daily) values ('Справи', true)
    on conflict (daily) where daily do update set daily = true
    returning id`;
  return row.id;
}

export type NewList = {
  title: string;
  event_id?: string | null;
  items?: string[];
  groups?: { title: string; items?: string[] }[];
};

export async function createList(input: NewList): Promise<CalList> {
  const id = await db().begin(async (tx) => {
    const [list] = await tx<{ id: string }[]>`
      insert into cal_lists (title, event_id) values (${input.title}, ${input.event_id ?? null}) returning id`;
    for (const title of input.items ?? []) await tx`insert into cal_list_items (list_id, title) values (${list.id}, ${title})`;
    for (const g of input.groups ?? []) {
      const [group] = await tx<{ id: string }[]>`
        insert into cal_list_groups (list_id, title) values (${list.id}, ${g.title}) returning id`;
      for (const title of g.items ?? [])
        await tx`insert into cal_list_items (list_id, group_id, title) values (${list.id}, ${group.id}, ${title})`;
    }
    return list.id;
  });
  return (await getList(id))!;
}

export async function updateList(id: string, patch: { title?: string; event_id?: string | null }): Promise<CalList | null> {
  const data = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  if (Object.keys(data).length) {
    const sql = db();
    await sql`update cal_lists set ${sql(data)} where id = ${id}`;
  }
  return getList(id);
}

/** Щоденний список не видаляється (він один і потрібен для «Справ»). */
export async function deleteList(id: string): Promise<boolean> {
  const rows = await db()`delete from cal_lists where id = ${id} and not daily returning id`;
  return rows.length > 0;
}

/** Копія списку з тими самими групами й пунктами, без галочок і без прив'язки до події. */
export async function copyList(id: string, title?: string): Promise<CalList | null> {
  const src = await getList(id);
  if (!src) return null;
  return createList({
    title: title || `${src.title} (копія)`,
    items: src.items.filter((i) => !i.group_id).map((i) => i.title),
    groups: src.groups.map((g) => ({ title: g.title, items: src.items.filter((i) => i.group_id === g.id).map((i) => i.title) })),
  });
}

/** Група за назвою (без регістру): знаходить наявну або створює. */
export async function ensureGroup(listId: string, title: string): Promise<CalListGroup> {
  const sql = db();
  const [found] = await sql<CalListGroup[]>`
    select id, list_id, title, created_at from cal_list_groups where list_id = ${listId} and lower(title) = lower(${title}) limit 1`;
  if (found) return found;
  const [row] = await sql<CalListGroup[]>`
    insert into cal_list_groups (list_id, title) values (${listId}, ${title}) returning id, list_id, title, created_at`;
  return row;
}

export async function renameGroup(id: string, title: string): Promise<CalListGroup | null> {
  const [row] = await db()<CalListGroup[]>`
    update cal_list_groups set title = ${title} where id = ${id} returning id, list_id, title, created_at`;
  return row ?? null;
}

/** Видаляє групу разом з її пунктами. */
export async function deleteGroup(id: string): Promise<void> {
  await db()`delete from cal_list_groups where id = ${id}`;
}

/** Новий пункт. Той самий текст, надісланий повторно за кілька секунд (подвійне натискання), не дублюється. */
export async function addItem(listId: string, title: string, groupId: string | null = null): Promise<CalListItem> {
  return db().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${"cal_list_item:" + listId + ":" + title}))`;
    const [recent] = await tx<CalListItem[]>`
      select id, list_id, group_id, title, done_at, (done_at at time zone 'Europe/Kyiv')::date as done_on, created_at from cal_list_items
      where list_id = ${listId} and title = ${title} and group_id is not distinct from ${groupId}
        and done_at is null and created_at > now() - interval '10 seconds'
      limit 1`;
    if (recent) return recent;
    const [row] = await tx<CalListItem[]>`
      insert into cal_list_items (list_id, group_id, title) values (${listId}, ${groupId}, ${title})
      returning id, list_id, group_id, title, done_at, (done_at at time zone 'Europe/Kyiv')::date as done_on, created_at`;
    return row;
  });
}

export async function setItemDone(id: string, done: boolean): Promise<CalListItem | null> {
  const sql = db();
  const [row] = await sql<CalListItem[]>`
    update cal_list_items set done_at = ${done ? sql`now()` : null} where id = ${id} returning id, list_id, group_id, title, done_at, (done_at at time zone 'Europe/Kyiv')::date as done_on, created_at`;
  return row ?? null;
}

export async function renameItem(id: string, title: string): Promise<CalListItem | null> {
  const sql = db();
  const [row] = await sql<CalListItem[]>`update cal_list_items set title = ${title} where id = ${id} returning id, list_id, group_id, title, done_at, (done_at at time zone 'Europe/Kyiv')::date as done_on, created_at`;
  return row ?? null;
}

export async function deleteItem(id: string): Promise<void> {
  await db()`delete from cal_list_items where id = ${id}`;
}

/** Повертає щойно видалений пункт на те саме місце (порядок — за created_at) з тією ж галочкою. */
export async function restoreItem(item: CalListItem): Promise<void> {
  await db()`
    insert into cal_list_items (id, list_id, group_id, title, done_at, created_at)
    values (${item.id}, ${item.list_id}, ${item.group_id}, ${item.title}, ${item.done_at}, ${item.created_at})
    on conflict (id) do nothing`;
}

/** «Очистити виконані»: видаляє відмічені пункти списку. */
export async function clearDone(listId: string): Promise<number> {
  const rows = await db()`delete from cal_list_items where list_id = ${listId} and done_at is not null returning id`;
  return rows.length;
}
