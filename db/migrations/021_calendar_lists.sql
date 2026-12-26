-- Списки (to-do): «Справи» на кожен день і чек-листи (поїздка, підготовка до події) з групами пунктів.
-- Список можна прив'язати до події календаря. Старі справи переносяться в щоденний список «Справи»;
-- таблиця cal_todos лишається як є (нічого не видаляємо), код її більше не читає.
create table if not exists cal_lists (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  -- Щоденний список («Справи»): виконане наступного дня переходить у згорнуте «Виконані». Такий список один.
  daily boolean not null default false,
  event_id uuid references cal_events (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists cal_lists_one_daily on cal_lists (daily) where daily;

create table if not exists cal_list_groups (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references cal_lists (id) on delete cascade,
  title text not null,
  -- clock_timestamp(), а не now(): пункти, додані однією командою, зберігають свій порядок.
  created_at timestamptz not null default clock_timestamp()
);

create table if not exists cal_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references cal_lists (id) on delete cascade,
  group_id uuid references cal_list_groups (id) on delete cascade,
  title text not null,
  done_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists cal_list_items_list_idx on cal_list_items (list_id);

alter table cal_lists enable row level security;
alter table cal_list_groups enable row level security;
alter table cal_list_items enable row level security;

insert into cal_lists (title, daily)
select 'Справи', true where not exists (select 1 from cal_lists where daily);

insert into cal_list_items (list_id, title, done_at, created_at)
select l.id, t.title, t.done_at, t.created_at
from cal_todos t cross join cal_lists l
where l.daily and not exists (select 1 from cal_list_items i where i.list_id = l.id);
