-- «Колись»: задуми без дати (серіал, заклад, поїздка). Висять, доки не призначиш дату —
-- тоді запис стає подією календаря й зникає звідси.
create table if not exists cal_someday (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  tag_id uuid references cal_tags (id) on delete set null,
  place text,
  place_no_map boolean not null default false,
  url text,
  note text,
  created_at timestamptz not null default now()
);

alter table cal_someday enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'studyhub_app') then
    grant select, insert, update, delete on cal_someday to studyhub_app;
    create policy studyhub_app_all on cal_someday for all to studyhub_app using (true) with check (true);
  end if;
end $$;
