-- Цикл: дні початку й кінця місячних — щоб пам'ятати, коли були попередні. Окремо від подій календаря:
-- не потрапляє в «Сьогодні» / «Пізніше» / «Минулі», лише у власний згорнутий блок «Цикл».
create table cal_cycles (
  id uuid primary key default gen_random_uuid(),
  start_date date not null,
  -- null — ще триває.
  end_date date check (end_date is null or end_date >= start_date),
  note text,
  created_at timestamptz not null default now()
);

create index cal_cycles_start on cal_cycles (start_date desc);
alter table cal_cycles enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'studyhub_app') then
    grant select, insert, update, delete on cal_cycles to studyhub_app;
    create policy studyhub_app_all on cal_cycles for all to studyhub_app using (true) with check (true);
  end if;
end $$;
