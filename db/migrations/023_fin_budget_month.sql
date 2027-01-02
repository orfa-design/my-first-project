-- «За подіями»: місяць, до якого витрата належить у бюджеті (квитки на березневу поїздку, куплені в грудні).
-- Без нього — місяць початку мітки з датами, інакше — дата операції. Справжня дата операції не змінюється.
alter table fin_transactions add column if not exists budget_month date check (extract(day from budget_month) = 1);
-- Сплачені періоди регулярних платежів (з операцією чи позначені вручну) — щоб позначку можна було скасувати.
create table if not exists fin_recurring_paid (id uuid primary key default gen_random_uuid(), recurring_id uuid not null references fin_recurring(id) on delete cascade, due_date date not null, tx_id uuid references fin_transactions(id) on delete set null, created_at timestamptz not null default now());
create index if not exists fin_recurring_paid_rec_idx on fin_recurring_paid (recurring_id, due_date);
