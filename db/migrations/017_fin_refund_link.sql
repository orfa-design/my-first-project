-- Фінанси: повернення прив'язується до витрати, за яку повернули (поділили рахунок, магазин повернув гроші).
-- Повернення бере категорію витрати й віднімається саме з неї; біля витрати видно «твою частку».

alter table fin_transactions
  add column if not exists refund_of uuid references fin_transactions(id) on delete set null;

create index if not exists fin_transactions_refund_of_idx on fin_transactions (refund_of) where refund_of is not null;
