-- Новини: читання публічних Telegram-каналів через їхню вебверсію (t.me/s/<канал>).
-- /news — за паролем (з керуванням каналами), /n/<ключ> — секретне посилання лише для читання.

create table tg_channels (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  title text,
  description text,
  avatar_url text,
  position int not null default 0,
  -- Найбільший id поста на момент додавання: старіші за нього не вважаються непрочитаними.
  baseline_post_id int,
  last_fetched_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create table tg_posts (
  channel_id uuid not null references tg_channels (id) on delete cascade,
  post_id int not null,
  date timestamptz,
  -- Уже очищений HTML (лише кілька тегів форматування й посилання).
  html text not null default '',
  photos text[] not null default '{}',
  video jsonb,
  poll text,
  forwarded_from text,
  link_preview jsonb,
  views text,
  fetched_at timestamptz not null default now(),
  primary key (channel_id, post_id)
);

-- До якого поста дочитано: окремо для кожного читача ('owner' — сторінка за паролем, 'share' — секретне посилання).
create table tg_reads (
  reader text not null,
  channel_id uuid not null references tg_channels (id) on delete cascade,
  last_read_post_id int not null,
  primary key (reader, channel_id)
);

alter table tg_channels enable row level security;
alter table tg_posts enable row level security;
alter table tg_reads enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'studyhub_app') then
    grant select, insert, update, delete on tg_channels, tg_posts, tg_reads to studyhub_app;
    create policy studyhub_app_all on tg_channels for all to studyhub_app using (true) with check (true);
    create policy studyhub_app_all on tg_posts for all to studyhub_app using (true) with check (true);
    create policy studyhub_app_all on tg_reads for all to studyhub_app using (true) with check (true);
  end if;
end $$;

-- Секретне посилання для читання.
insert into sh_share_links (kind, token)
values ('news', substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))
on conflict (kind) do nothing;

-- Перші канали (пости підтягнуться при першому відкритті).
insert into tg_channels (username, position) values
  ('ssternenko', 1), ('ShrikeNews', 2), ('gruntmedia', 3), ('geek_journal_official', 4), ('alphacentaurichannel', 5)
on conflict (username) do nothing;
