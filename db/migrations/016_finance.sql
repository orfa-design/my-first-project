-- Фінанси (docs/FINANCE.md): рахунки, категорії у два рівні, операції, правила автокатегорій,
-- регулярні платежі. Лише гривня; суми — у копійках, завжди додатні (напрям — у kind).

create table if not exists fin_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- manual — скріни, чат, сайт; mono — згодом із API Monobank (external_id — id рахунку в банку).
  source text not null default 'manual' check (source in ('manual', 'mono')),
  external_id text unique,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_accounts_name on fin_accounts (lower(name));

insert into fin_accounts (name) values ('Mono Чорна'), ('Mono Біла'), ('ПриватБанк'), ('Готівка')
on conflict do nothing;

-- Два рівні: група (parent_id is null) і підкатегорія. Окремо витрати й доходи.
create table if not exists fin_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'expense' check (kind in ('expense', 'income')),
  parent_id uuid references fin_categories (id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_categories_name
  on fin_categories (kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table if not exists fin_recurring (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  -- Приблизна сума платежу, копійки.
  amount bigint not null check (amount > 0),
  category_id uuid references fin_categories (id) on delete set null,
  -- 1 — щомісяця, 12 — щороку, 6 — раз на семестр тощо.
  every_months int not null default 1 check (every_months between 1 and 24),
  next_date date not null,
  -- Розстрочка: скільки платежів лишилося (null — безстроково). На 0 платіж вимикається.
  installments_left int check (installments_left >= 0),
  -- Текст, за яким операція впізнається як цей платіж («spotify»); без нього — лише вручну.
  match text,
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists fin_transactions (
  id uuid primary key default gen_random_uuid(),
  occurred_on date not null,
  occurred_time time,
  amount bigint not null check (amount > 0),
  -- refund — повернення (магазин, друзі за спільне): зменшує витрати своєї категорії, не дохід;
  -- transfer — між своїми рахунками (зокрема готівка, купівля валюти); ignored — не враховувати
  -- (блокування й одразу повернення тієї самої суми тощо).
  kind text not null check (kind in ('expense', 'refund', 'income', 'transfer', 'ignored')),
  account_id uuid references fin_accounts (id) on delete set null,
  description text not null default '',
  mcc int,
  category_id uuid references fin_categories (id) on delete set null,
  -- Дохід від чоловіка.
  from_partner boolean not null default false,
  note text,
  source text not null default 'chat' check (source in ('mono', 'statement', 'screenshot', 'chat', 'site')),
  -- id операції в банку (Monobank) — щоб не було дублікатів.
  external_id text unique,
  recurring_id uuid references fin_recurring (id) on delete set null,
  needs_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fin_transactions_date on fin_transactions (occurred_on desc, occurred_time desc nulls last);
create index if not exists fin_transactions_category on fin_transactions (category_id);

-- «Опис містить pattern» → категорія (і, за потреби, тип: переказ між своїми тощо).
create table if not exists fin_rules (
  id uuid primary key default gen_random_uuid(),
  pattern text not null check (pattern = lower(pattern) and length(pattern) > 1),
  category_id uuid references fin_categories (id) on delete cascade,
  kind text check (kind in ('expense', 'refund', 'income', 'transfer', 'ignored')),
  created_at timestamptz not null default now(),
  check (category_id is not null or kind is not null)
);
create unique index if not exists fin_rules_pattern on fin_rules (pattern);

do $$
declare t text;
begin
  foreach t in array array['fin_accounts', 'fin_categories', 'fin_recurring', 'fin_transactions', 'fin_rules'] loop
    execute format('alter table %I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'studyhub_app') then
      execute format('grant select, insert, update, delete on %I to studyhub_app', t);
      execute format('create policy studyhub_app_all on %I for all to studyhub_app using (true) with check (true)', t);
    end if;
  end loop;
end $$;
