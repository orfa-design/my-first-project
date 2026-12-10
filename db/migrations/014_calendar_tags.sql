-- Мітки подій замість «чия подія»: одна необов'язкова мітка на подію («Подія», «Ідея», «Сікрет Санта», ім'я людини).
-- Мітка — окремий запис (назва + колір на майбутнє), тож перейменування й кольори не чіпають самі події.
create table if not exists cal_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- Поки не використовується: усі мітки фіолетові. Зарезервовано під різні кольори.
  color text,
  created_at timestamptz not null default now()
);

create unique index if not exists cal_tags_name_unique on cal_tags (lower(name));

alter table cal_events add column if not exists tag_id uuid references cal_tags (id) on delete set null;

alter table cal_tags enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'studyhub_app') then
    grant select, insert, update, delete on cal_tags to studyhub_app;
    create policy studyhub_app_all on cal_tags for all to studyhub_app using (true) with check (true);
  end if;
end $$;

-- Існуючі «чиїсь» події: ім'я стає міткою. Старі колонки owner/person лишаємо (нічого не втрачаємо), код їх більше не читає.
insert into cal_tags (name)
select distinct on (lower(person)) person from cal_events where owner = 'other' and person is not null and person <> ''
on conflict do nothing;

update cal_events e set tag_id = t.id
from cal_tags t
where e.owner = 'other' and e.person is not null and lower(t.name) = lower(e.person) and e.tag_id is null;
