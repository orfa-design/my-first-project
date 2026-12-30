-- Ліміти: групи категорій постійні (як мітки), а сума — своя на кожен місяць.
-- Наявні ліміти переносяться: назва → група, суми — у свої місяці. Старий fin_limits видаляється.
create table if not exists fin_limit_groups (id uuid primary key default gen_random_uuid(), title text not null, category_ids uuid[] not null default '{}', hidden boolean not null default false, sort int not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index if not exists fin_limit_groups_title_idx on fin_limit_groups (lower(title));
create table if not exists fin_limit_amounts (group_id uuid not null references fin_limit_groups(id) on delete cascade, month date not null check (extract(day from month) = 1), amount bigint not null check (amount > 0), primary key (group_id, month));
insert into fin_limit_groups (title, category_ids, sort) select distinct on (lower(title)) title, category_ids, sort from fin_limits order by lower(title), month desc on conflict do nothing;
insert into fin_limit_amounts (group_id, month, amount) select g.id, l.month, l.amount from fin_limits l join fin_limit_groups g on lower(g.title) = lower(l.title) on conflict do nothing;
drop table if exists fin_limits;
