-- Мітки фінансів: зшивають операції різних категорій в один «проєкт» (поїздка, ремонт, свято).
-- Одна мітка на операцію. Дати — за бажанням: тоді сайт пропонує позначити операції за ці дні.
create table if not exists fin_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date,
  end_date date,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_tags_name_idx on fin_tags (lower(name));

alter table fin_transactions add column if not exists tag_id uuid references fin_tags(id) on delete set null;
create index if not exists fin_transactions_tag_idx on fin_transactions (tag_id) where tag_id is not null;
