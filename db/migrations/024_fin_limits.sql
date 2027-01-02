-- Ліміти: «на ці категорії цього місяця дозволяю собі не більше N». Кожен місяць — свої записи
-- (зміна в лютому не чіпає січень); новий місяць заповнюється копією з іншого або з нуля.
create table if not exists fin_limits (id uuid primary key default gen_random_uuid(), month date not null check (extract(day from month) = 1), title text not null, amount bigint not null check (amount > 0), category_ids uuid[] not null default '{}', sort int not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists fin_limits_month_idx on fin_limits (month);
