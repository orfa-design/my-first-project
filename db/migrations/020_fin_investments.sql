-- Інвестиційні позиції (облігація, фонд, депозит): до позиції прив'язуються купівля, купони й погашення.
-- Позиція закрита, коли є повернення вкладеного (погашення чи продаж).
create table if not exists fin_investments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  isin text,
  note text,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_investments_isin_idx on fin_investments (isin) where isin is not null;

alter table fin_transactions add column if not exists investment_id uuid references fin_investments(id) on delete set null;
create index if not exists fin_transactions_investment_idx on fin_transactions (investment_id) where investment_id is not null;
