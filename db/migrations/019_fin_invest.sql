-- Інвестиції: переказ «між своїми», що є вкладенням (in) чи поверненням вкладеного (out). Не витрата й не дохід.
alter table fin_transactions add column if not exists invest text check (invest in ('in', 'out'));
create index if not exists fin_transactions_invest_idx on fin_transactions (invest) where invest is not null;
-- Погашення облігацій, уже внесені з виписок, — повернення вкладеного.
update fin_transactions set invest = 'out'
where invest is null and kind = 'transfer' and description ilike '%погашення за ЦП%';
