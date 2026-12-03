-- O mês da fatura identifica o vencimento de cada cartão.
begin;
create or replace function public.domus_card_statement_items(
  p_credit_card_id bigint,
  p_statement_month date
)
returns table (
  outgoing_id bigint,
  description varchar,
  value numeric,
  transaction_date date
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  owner_id bigint := public.ensure_current_domus_user();
  closing_day smallint;
  payment_day smallint;
  closing_month date;
  due_date date;
  cycle_end date;
  previous_cycle_end date;
begin
  if p_statement_month <> date_trunc('month', p_statement_month)::date then
    raise exception 'O mês da fatura deve ser informado no primeiro dia do mês' using errcode = '22007';
  end if;

  select c.statement_closing_day, c.due_day into closing_day, payment_day
  from public.credit_cards c
  where c.id = p_credit_card_id and c.user_id = owner_id and c.active;

  if not found then
    raise exception 'Cartão não encontrado' using errcode = 'P0002';
  end if;
  if closing_day is null then
    raise exception 'Informe o dia de fechamento do cartão antes de conferir a fatura' using errcode = '22023';
  end if;

  if payment_day is null then
    raise exception 'Informe o dia de vencimento do cartão antes de conferir a fatura' using errcode = '22023';
  end if;
  due_date := least(p_statement_month + (payment_day - 1), (p_statement_month + interval '1 month - 1 day')::date);
  closing_month := p_statement_month;
  cycle_end := least(closing_month + (closing_day - 1), (closing_month + interval '1 month - 1 day')::date);
  if due_date <= cycle_end then
    closing_month := (closing_month - interval '1 month')::date;
    cycle_end := least(closing_month + (closing_day - 1), (closing_month + interval '1 month - 1 day')::date);
  end if;
  previous_cycle_end := least((closing_month - interval '1 month')::date + (closing_day - 1), (closing_month - interval '1 day')::date);

  return query
  with scheduled_charges as (
    select
      o.id,
      o.description,
      public.domus_installment_value(o.value, o.installment_total, o.duration_in_months, ((extract(year from charge_month)::integer - extract(year from o.start_date)::integer) * 12 + extract(month from charge_month)::integer - extract(month from o.start_date)::integer)) as value,
      make_date(
          extract(year from charge_month)::integer,
          extract(month from charge_month)::integer,
          least(
            extract(day from purchase.date)::integer,
            extract(day from date_trunc('month', charge_month) + interval '1 month - 1 day')::integer
          )
        ) as charge_date
    from public.outgoing o
    cross join lateral (select coalesce((o.purchase_at at time zone 'America/Sao_Paulo')::date, o.start_date) as date) purchase
    cross join lateral generate_series(
      date_trunc('month', purchase.date)::date,
      date_trunc('month', purchase.date + ((o.duration_in_months - 1) || ' months')::interval)::date,
      interval '1 month'
    ) as charge_month
    where o.user_id = owner_id
      and o.credit_card_id = p_credit_card_id
      and o.payment_type = 'Cartão de Crédito'
      and public.domus_expense_occurs(purchase.date, o.duration_in_months, o.frequency, charge_month::date)
  )
  select sc.id, sc.description, sc.value, sc.charge_date
  from scheduled_charges sc
  where sc.charge_date >= previous_cycle_end and sc.charge_date < cycle_end
  order by sc.charge_date, sc.id;
end;
$$;


create or replace function public.domus_monthly_payments(p_year_month varchar)
returns table (
  outgoing_id bigint,
  description varchar,
  value numeric,
  category varchar,
  payment_type varchar,
  frequency varchar,
  start_date date,
  year_month varchar,
  paid boolean,
  credit_card_id bigint
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with owner as (select public.ensure_current_domus_user() as id), target as (
    select to_date(p_year_month || '-01', 'YYYY-MM-DD') as month_start
  )
  select o.id, o.description, public.domus_installment_value(o.value, o.installment_total, o.duration_in_months, ((extract(year from target.month_start)::integer - extract(year from o.start_date)::integer) * 12 + extract(month from target.month_start)::integer - extract(month from o.start_date)::integer)), o.category, o.payment_type, o.frequency,
         o.start_date, p_year_month,
         coalesce(ps.paid, false), o.credit_card_id
  from public.outgoing o
  cross join owner
  cross join target
  left join public.payment_status ps
    on ps.outgoing_id = o.id and ps.year_month = p_year_month
  where o.user_id = owner.id
    and (o.payment_type in ('Boleto', 'Pix', 'Débito') or (o.payment_type = 'Cartão de Crédito' and (o.credit_card_id is null or not exists (select 1 from public.credit_cards c where c.id=o.credit_card_id and c.user_id=owner.id and c.active and c.statement_closing_day is not null and c.due_day is not null))))
    and public.domus_expense_occurs(o.start_date, o.duration_in_months, o.frequency, target.month_start)
  union all
  select o.id, o.description, item.value, o.category, o.payment_type, o.frequency,
    o.start_date, p_year_month, coalesce(ps.paid, false), o.credit_card_id
  from public.credit_cards c cross join owner cross join target
  cross join lateral public.domus_card_statement_items(c.id, target.month_start) item
  join public.outgoing o on o.id = item.outgoing_id and o.user_id = owner.id
  left join public.payment_status ps on ps.outgoing_id = o.id
    and ps.year_month = to_char(item.transaction_date, 'YYYY-MM')
  where c.user_id = owner.id and c.active and c.statement_closing_day is not null and c.due_day is not null
  order by 7, 1;
$$;


commit;
