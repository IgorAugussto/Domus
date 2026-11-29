-- Preferências e alocações opcionais; não modifica dados financeiros existentes.
begin;
create table public.financial_policy (
  user_id bigint primary key references public.users(id),
  margin_kind text check (margin_kind in ('amount','percent')),
  margin_value numeric(14,2),
  monthly_contribution numeric(14,2),
  essential_monthly_expenses numeric(14,2),
  reserve_target_months smallint,
  reserve_in_use boolean not null default false,
  updated_at timestamptz not null default now(),
  check ((margin_kind is null and margin_value is null) or (margin_kind is not null and margin_value >= 0 and (margin_kind <> 'percent' or margin_value <= 100))),
  check (monthly_contribution is null or monthly_contribution >= 0),
  check (essential_monthly_expenses is null or essential_monthly_expenses >= 0),
  check (reserve_target_months is null or reserve_target_months between 1 and 120)
);
create table public.financial_goals (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id),
  name text not null check (length(trim(name)) between 1 and 100),
  target_amount numeric(14,2) not null check (target_amount > 0),
  target_date date,
  priority text not null default 'flexible' check (priority in ('flexible','required')),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.financial_allocations (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id),
  account_id bigint not null references public.financial_accounts(id),
  kind text not null check (kind in ('reserve','goal')),
  goal_id bigint references public.financial_goals(id),
  amount numeric(14,2) not null check (amount > 0),
  updated_at timestamptz not null default now(),
  check ((kind = 'reserve' and goal_id is null) or (kind = 'goal' and goal_id is not null))
);
create unique index financial_allocation_reserve_unique on public.financial_allocations(user_id,account_id) where kind = 'reserve';
create unique index financial_allocation_goal_unique on public.financial_allocations(user_id,account_id,goal_id) where kind = 'goal';
alter table public.financial_policy enable row level security;
alter table public.financial_goals enable row level security;
alter table public.financial_allocations enable row level security;
revoke all on public.financial_policy, public.financial_goals, public.financial_allocations from public, anon, authenticated;
create policy financial_policy_read on public.financial_policy for select to authenticated using (user_id = public.current_domus_user_id());
create policy financial_goals_read on public.financial_goals for select to authenticated using (user_id = public.current_domus_user_id());
create policy financial_allocations_read on public.financial_allocations for select to authenticated using (user_id = public.current_domus_user_id());
grant select on public.financial_policy, public.financial_goals, public.financial_allocations to authenticated;

create or replace function public.domus_save_financial_policy(p_margin_kind text, p_margin_value numeric, p_monthly_contribution numeric, p_essential_expenses numeric, p_reserve_target_months integer, p_reserve_in_use boolean)
returns void language plpgsql security definer set search_path = public, pg_catalog as $$
declare owner_id bigint := public.ensure_current_domus_user();
begin
  if (p_margin_kind is null) <> (p_margin_value is null) or (p_margin_kind is not null and p_margin_kind not in ('amount','percent'))
    or (p_margin_value is not null and (p_margin_value < 0 or p_margin_value > 999999999999.99 or p_margin_value <> round(p_margin_value,2) or (p_margin_kind='percent' and p_margin_value > 100)))
    or (p_monthly_contribution is not null and (p_monthly_contribution < 0 or p_monthly_contribution > 999999999999.99 or p_monthly_contribution <> round(p_monthly_contribution,2)))
    or (p_essential_expenses is not null and (p_essential_expenses < 0 or p_essential_expenses > 999999999999.99 or p_essential_expenses <> round(p_essential_expenses,2)))
    or (p_reserve_target_months is not null and p_reserve_target_months not between 1 and 120) or p_reserve_in_use is null
  then raise exception 'Preferências inválidas' using errcode='22023'; end if;
  insert into public.financial_policy(user_id,margin_kind,margin_value,monthly_contribution,essential_monthly_expenses,reserve_target_months,reserve_in_use)
  values(owner_id,p_margin_kind,p_margin_value,p_monthly_contribution,p_essential_expenses,p_reserve_target_months,p_reserve_in_use)
  on conflict(user_id) do update set margin_kind=excluded.margin_kind, margin_value=excluded.margin_value,
    monthly_contribution=excluded.monthly_contribution, essential_monthly_expenses=excluded.essential_monthly_expenses, reserve_target_months=excluded.reserve_target_months,
    reserve_in_use=excluded.reserve_in_use, updated_at=now();
end; $$;

create or replace function public.domus_save_financial_goal(p_id bigint, p_name text, p_target_amount numeric, p_target_date date, p_priority text, p_archived boolean)
returns bigint language plpgsql security definer set search_path = public, pg_catalog as $$
declare owner_id bigint := public.ensure_current_domus_user(); result bigint;
begin
  if p_name is null or length(trim(p_name)) not between 1 and 100 or p_target_amount is null or p_target_amount <= 0
    or p_target_amount > 999999999999.99 or p_target_amount <> round(p_target_amount,2)
    or p_priority is null or p_priority not in ('flexible','required') or p_archived is null
  then raise exception 'Meta inválida' using errcode='22023'; end if;
  if p_id is null then
    insert into public.financial_goals(user_id,name,target_amount,target_date,priority,archived)
    values(owner_id,trim(p_name),p_target_amount,p_target_date,p_priority,p_archived) returning id into result;
  else
    perform 1 from public.financial_goals g where g.id=p_id and g.user_id=owner_id for update;
    if not found then raise exception 'Meta não encontrada' using errcode='P0002'; end if;
    if p_archived and exists(select 1 from public.financial_allocations x where x.user_id=owner_id and x.goal_id=p_id) then
      raise exception 'Libere os valores separados antes de arquivar a meta' using errcode='22023';
    end if;
    update public.financial_goals set name=trim(p_name),target_amount=p_target_amount,target_date=p_target_date,priority=p_priority,archived=p_archived
    where id=p_id and user_id=owner_id returning id into result;
    if result is null then raise exception 'Meta não encontrada' using errcode='P0002'; end if;
  end if;
  return result;
end; $$;

create or replace function public.domus_set_financial_allocation(p_account_id bigint, p_kind text, p_goal_id bigint, p_amount numeric)
returns void language plpgsql security definer set search_path = public, pg_catalog as $$
declare owner_id bigint := public.ensure_current_domus_user(); account_row public.financial_accounts%rowtype; allocation_id bigint; available numeric; other_allocations numeric;
begin
  if p_kind is null or p_kind not in ('reserve','goal') or (p_kind='reserve' and p_goal_id is not null) or (p_kind='goal' and p_goal_id is null)
    or p_amount is null or p_amount < 0 or p_amount > 999999999999.99 or p_amount <> round(p_amount,2)
  then raise exception 'Valor separado inválido' using errcode='22023'; end if;
  select * into account_row from public.financial_accounts a where a.id=p_account_id and a.user_id=owner_id for update;
  if not found then raise exception 'Conta não encontrada' using errcode='P0002'; end if;
  if p_kind='goal' then
    perform 1 from public.financial_goals g where g.id=p_goal_id and g.user_id=owner_id and not g.archived for update;
    if not found then raise exception 'Meta não encontrada' using errcode='P0002'; end if;
  end if;
  select x.id into allocation_id from public.financial_allocations x where x.user_id=owner_id and x.account_id=p_account_id and x.kind=p_kind and x.goal_id is not distinct from p_goal_id;
  select account_row.opening_balance + coalesce((select sum(x.delta) from public.financial_account_adjustments x where x.account_id=p_account_id),0)
    + coalesce((select sum(m.signed_amount) from public.financial_cash_movements m where m.account_id=p_account_id and m.user_id=owner_id),0) into available;
  select coalesce(sum(x.amount),0) into other_allocations from public.financial_allocations x where x.user_id=owner_id and x.account_id=p_account_id and x.id is distinct from allocation_id;
  if p_amount > 0 and other_allocations + p_amount > greatest(available,0) then
    raise exception 'O valor separado excede o saldo disponível da conta' using errcode='22023';
  end if;
  if p_amount=0 then
    delete from public.financial_allocations where id=allocation_id and user_id=owner_id;
  elsif allocation_id is null then
    insert into public.financial_allocations(user_id,account_id,kind,goal_id,amount) values(owner_id,p_account_id,p_kind,p_goal_id,p_amount);
  else
    update public.financial_allocations set amount=p_amount,updated_at=now() where id=allocation_id and user_id=owner_id;
  end if;
end; $$;
create or replace function public.domus_financial_policy_snapshot()
returns jsonb language plpgsql stable security definer set search_path = public, pg_catalog as $$
declare owner_id bigint := public.current_domus_user_id(); result jsonb;
begin
  if owner_id is null then raise exception 'Autenticação obrigatória' using errcode='42501'; end if;
  select jsonb_build_object(
    'policy',(select jsonb_build_object('marginKind',p.margin_kind,'marginValue',p.margin_value::text,'monthlyContribution',p.monthly_contribution::text,'essentialMonthlyExpenses',p.essential_monthly_expenses::text,
      'reserveTargetMonths',p.reserve_target_months,'reserveInUse',p.reserve_in_use) from public.financial_policy p where p.user_id=owner_id),
    'goals',coalesce((select jsonb_agg(jsonb_build_object('id',g.id::text,'name',g.name,'targetAmount',g.target_amount::text,
      'targetDate',g.target_date,'priority',g.priority,'archived',g.archived) order by g.id) from public.financial_goals g where g.user_id=owner_id),'[]'::jsonb),
    'allocations',coalesce((select jsonb_agg(jsonb_build_object('id',x.id::text,'accountId',x.account_id::text,'kind',x.kind,
      'goalId',x.goal_id::text,'amount',x.amount::text) order by x.id) from public.financial_allocations x where x.user_id=owner_id),'[]'::jsonb)
  ) into result;
  return result;
end; $$;
revoke all on function public.domus_save_financial_policy(text,numeric,numeric,numeric,integer,boolean), public.domus_save_financial_goal(bigint,text,numeric,date,text,boolean), public.domus_set_financial_allocation(bigint,text,bigint,numeric) from public, anon, authenticated;
grant execute on function public.domus_save_financial_policy(text,numeric,numeric,numeric,integer,boolean), public.domus_save_financial_goal(bigint,text,numeric,date,text,boolean), public.domus_set_financial_allocation(bigint,text,bigint,numeric) to authenticated;
revoke all on function public.domus_financial_policy_snapshot() from public, anon, authenticated;
grant execute on function public.domus_financial_policy_snapshot() to authenticated;
commit;
