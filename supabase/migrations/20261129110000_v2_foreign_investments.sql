-- Carteira em dólar e ativos estrangeiros. Nenhuma alteração de dados existentes.
begin;
create table public.foreign_wallets (
  user_id bigint primary key references public.users(id),
  opening_usd numeric(14,2) not null check (opening_usd >= 0),
  created_at timestamptz not null default now()
);
create table public.foreign_assets (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id),
  name text not null check (length(trim(name)) between 1 and 100),
  symbol text check (symbol is null or length(trim(symbol)) between 1 and 30),
  kind text not null check (kind in ('stock','etf','fund','other')),
  quantity numeric(20,8) check (quantity is null or quantity > 0),
  current_value_usd numeric(14,2) not null check (current_value_usd >= 0),
  valuation_date date not null,
  initial_value_usd numeric(14,2) not null check (initial_value_usd >= 0),
  initial_date date not null,
  spent_usd numeric(14,2) not null check (spent_usd >= 0),
  purchase_date date,
  request_key text not null check (length(request_key) between 16 and 128),
  archived boolean not null default false,
  archive_key text,
  unique(user_id,request_key),
  unique(user_id,archive_key),
  created_at timestamptz not null default now()
);
create table public.foreign_asset_valuations (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id),
  asset_id bigint not null references public.foreign_assets(id),
  value_usd numeric(14,2) not null check (value_usd >= 0),
  valuation_date date not null,
  request_key text not null check (length(request_key) between 16 and 128),
  created_at timestamptz not null default now(),
  unique(user_id,request_key)
);
create table public.foreign_usd_movements (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id),
  kind text not null check (kind in ('buy_usd','buy_asset','reverse_buy','reverse_asset','adjust_usd')),
  usd_delta numeric(15,2) not null,
  account_id bigint references public.financial_accounts(id),
  brl_delta numeric(14,2),
  asset_id bigint references public.foreign_assets(id),
  confirmed_usd numeric(14,2),
  effective_date date not null,
  reversal_of bigint unique references public.foreign_usd_movements(id),
  request_key text not null check (length(request_key) between 16 and 128),
  created_at timestamptz not null default now(),
  unique(user_id,request_key),
  check ((kind='buy_usd' and usd_delta>0 and brl_delta<0 and account_id is not null and asset_id is null and reversal_of is null)
      or (kind='buy_asset' and usd_delta<0 and brl_delta is null and account_id is null and asset_id is not null and reversal_of is null)
      or (kind='reverse_buy' and usd_delta<0 and brl_delta>0 and account_id is not null and asset_id is null and reversal_of is not null)
      or (kind='reverse_asset' and usd_delta>0 and brl_delta is null and account_id is null and asset_id is not null and reversal_of is not null)
      or (kind='adjust_usd' and confirmed_usd is not null and confirmed_usd>=0 and brl_delta is null and account_id is null and asset_id is null and reversal_of is null))
);
create index foreign_usd_movements_user_idx on public.foreign_usd_movements(user_id,id);
create index foreign_usd_movements_account_idx on public.foreign_usd_movements(account_id,id) where account_id is not null;
create index foreign_assets_user_idx on public.foreign_assets(user_id,id);
alter table public.foreign_wallets enable row level security;
alter table public.foreign_assets enable row level security;
alter table public.foreign_asset_valuations enable row level security;
alter table public.foreign_usd_movements enable row level security;
revoke all on public.foreign_wallets,public.foreign_assets,public.foreign_asset_valuations,public.foreign_usd_movements from public,anon,authenticated;
create policy foreign_wallets_owner on public.foreign_wallets for select to authenticated using(user_id=public.current_domus_user_id());
create policy foreign_assets_owner on public.foreign_assets for select to authenticated using(user_id=public.current_domus_user_id());
create policy foreign_valuations_owner on public.foreign_asset_valuations for select to authenticated using(user_id=public.current_domus_user_id());
create policy foreign_usd_movements_owner on public.foreign_usd_movements for select to authenticated using(user_id=public.current_domus_user_id());
grant select on public.foreign_wallets,public.foreign_assets,public.foreign_asset_valuations,public.foreign_usd_movements to authenticated;

create or replace function public.domus_create_foreign_wallet(p_opening_usd numeric)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare owner_id bigint:=public.ensure_current_domus_user(); existing numeric;
begin
 if p_opening_usd is null or p_opening_usd<0 or p_opening_usd>999999999999.99 or p_opening_usd<>round(p_opening_usd,2) then raise exception 'Informe o saldo em dólar com até duas casas decimais' using errcode='22023'; end if;
 insert into public.foreign_wallets(user_id,opening_usd) values(owner_id,p_opening_usd) on conflict(user_id) do nothing;
 select w.opening_usd into existing from public.foreign_wallets w where w.user_id=owner_id;
 if existing<>p_opening_usd then raise exception 'O saldo inicial em dólares já foi definido' using errcode='22023'; end if;
end; $$;

create or replace function public.domus_adjust_foreign_wallet(p_confirmed_usd numeric,p_request_key text)
returns bigint language plpgsql security definer set search_path=public,pg_catalog as $$
declare owner_id bigint:=public.ensure_current_domus_user(); initial numeric; previous numeric; existing public.foreign_usd_movements%rowtype; result bigint;
begin
 if p_confirmed_usd is null or p_confirmed_usd<0 or p_confirmed_usd>999999999999.99 or p_confirmed_usd<>round(p_confirmed_usd,2) or p_request_key is null or length(p_request_key) not between 16 and 128 then raise exception 'Informe um saldo válido com até duas casas decimais' using errcode='22023'; end if;
 select w.opening_usd into initial from public.foreign_wallets w where w.user_id=owner_id for update;
 if not found then raise exception 'Carteira não encontrada' using errcode='P0002'; end if;
 select * into existing from public.foreign_usd_movements m where m.user_id=owner_id and m.request_key=p_request_key;
 if found then if existing.kind='adjust_usd' and existing.confirmed_usd=p_confirmed_usd then return existing.id; end if; raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_assets a where a.user_id=owner_id and (a.request_key=p_request_key or a.archive_key=p_request_key)) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_asset_valuations v where v.user_id=owner_id and v.request_key=p_request_key) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 select initial+coalesce(sum(m.usd_delta),0) into previous from public.foreign_usd_movements m where m.user_id=owner_id;
 insert into public.foreign_usd_movements(user_id,kind,usd_delta,confirmed_usd,effective_date,request_key)
 values(owner_id,'adjust_usd',p_confirmed_usd-previous,p_confirmed_usd,(now() at time zone 'America/Sao_Paulo')::date,p_request_key) returning id into result;
 return result;
end; $$;

create or replace function public.domus_buy_usd(p_account_id bigint,p_brl_amount numeric,p_usd_amount numeric,p_date date,p_request_key text)
returns bigint language plpgsql security definer set search_path=public,pg_catalog as $$
declare owner_id bigint:=public.ensure_current_domus_user(); account_row public.financial_accounts%rowtype; latest_adjustment date; wallet_date date; latest_usd_adjustment date; old public.foreign_usd_movements%rowtype; new_id bigint;
begin
 if p_brl_amount is null or p_brl_amount<=0 or p_brl_amount>999999999999.99 or p_brl_amount<>round(p_brl_amount,2) or p_usd_amount is null or p_usd_amount<=0 or p_usd_amount>999999999999.99 or p_usd_amount<>round(p_usd_amount,2) then raise exception 'Informe valores positivos com até duas casas decimais' using errcode='22023'; end if;
 if p_request_key is null or length(p_request_key) not between 16 and 128 then raise exception 'Identificador inválido' using errcode='22023'; end if;
 if p_date is null or p_date>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data não pode ser futura' using errcode='22023'; end if;
 select * into account_row from public.financial_accounts a where a.id=p_account_id and a.user_id=owner_id for update;
 if not found then raise exception 'Conta não encontrada' using errcode='P0002'; end if;
 select (w.created_at at time zone 'America/Sao_Paulo')::date into wallet_date from public.foreign_wallets w where w.user_id=owner_id for update;
 if not found then raise exception 'Informe primeiro o saldo inicial em dólares' using errcode='22023'; end if;
 select * into old from public.foreign_usd_movements m where m.user_id=owner_id and m.request_key=p_request_key;
 if found then
   if old.kind='buy_usd' and old.account_id=p_account_id and old.brl_delta=-p_brl_amount and old.usd_delta=p_usd_amount and old.effective_date=p_date then return old.id; end if;
   raise exception 'Identificador já usado para outra operação' using errcode='23505';
 end if;
 if exists(select 1 from public.foreign_assets a where a.user_id=owner_id and (a.request_key=p_request_key or a.archive_key=p_request_key)) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_asset_valuations v where v.user_id=owner_id and v.request_key=p_request_key) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if p_date<account_row.opening_date then raise exception 'A data é anterior ao saldo inicial da conta' using errcode='22023'; end if;
 select max((x.created_at at time zone 'America/Sao_Paulo')::date) into latest_adjustment from public.financial_account_adjustments x where x.account_id=p_account_id;
 if latest_adjustment is not null and p_date<latest_adjustment then raise exception 'A data é anterior ao último ajuste de saldo' using errcode='22023'; end if;
 select max(m.effective_date) into latest_usd_adjustment from public.foreign_usd_movements m where m.user_id=owner_id and m.kind='adjust_usd';
 if p_date<wallet_date or (latest_usd_adjustment is not null and p_date<latest_usd_adjustment) then raise exception 'A data é anterior ao saldo inicial ou ao último ajuste em dólares' using errcode='22023'; end if;
 insert into public.foreign_usd_movements(user_id,kind,usd_delta,account_id,brl_delta,effective_date,request_key)
 values(owner_id,'buy_usd',p_usd_amount,p_account_id,-p_brl_amount,p_date,p_request_key) returning id into new_id;
 return new_id;
end; $$;

create or replace function public.domus_reverse_usd_purchase(p_id bigint,p_request_key text)
returns bigint language plpgsql security definer set search_path=public,pg_catalog as $$
declare owner_id bigint:=public.ensure_current_domus_user(); original public.foreign_usd_movements%rowtype; existing public.foreign_usd_movements%rowtype; balance numeric; result bigint; initial numeric;
begin
 if p_request_key is null or length(p_request_key) not between 16 and 128 then raise exception 'Identificador inválido' using errcode='22023'; end if;
 select * into original from public.foreign_usd_movements m where m.id=p_id and m.user_id=owner_id and m.kind='buy_usd';
 if not found then raise exception 'Compra não encontrada' using errcode='P0002'; end if;
 perform 1 from public.financial_accounts a where a.id=original.account_id and a.user_id=owner_id for update;
 select w.opening_usd into initial from public.foreign_wallets w where w.user_id=owner_id for update;
 select * into existing from public.foreign_usd_movements m where m.user_id=owner_id and m.request_key=p_request_key;
 if found then if existing.kind='reverse_buy' and existing.reversal_of=p_id then return existing.id; end if; raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_assets a where a.user_id=owner_id and (a.request_key=p_request_key or a.archive_key=p_request_key)) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_asset_valuations v where v.user_id=owner_id and v.request_key=p_request_key) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_usd_movements m where m.reversal_of=p_id) then raise exception 'Compra já estornada' using errcode='22023'; end if;
 select initial+coalesce(sum(m.usd_delta),0) into balance from public.foreign_usd_movements m where m.user_id=owner_id;
 if balance<original.usd_delta then raise exception 'Saldo em dólares insuficiente para estornar; revise os investimentos primeiro' using errcode='22023'; end if;
 insert into public.foreign_usd_movements(user_id,kind,usd_delta,account_id,brl_delta,effective_date,reversal_of,request_key)
 values(owner_id,'reverse_buy',-original.usd_delta,original.account_id,-original.brl_delta,(now() at time zone 'America/Sao_Paulo')::date,p_id,p_request_key) returning id into result;
 return result;
end; $$;

create or replace function public.domus_create_foreign_asset(p_name text,p_symbol text,p_kind text,p_quantity numeric,p_value_usd numeric,p_date date,p_spent_usd numeric,p_purchase_date date,p_request_key text)
returns bigint language plpgsql security definer set search_path=public,pg_catalog as $$
declare owner_id bigint:=public.ensure_current_domus_user(); initial numeric; balance numeric; wallet_date date; latest_usd_adjustment date; existing public.foreign_assets%rowtype; new_id bigint;
begin
 if p_name is null or length(trim(p_name)) not between 1 and 100 or (p_symbol is not null and length(trim(p_symbol))>30) or p_kind is null or p_kind not in ('stock','etf','fund','other')
 or (p_quantity is not null and (p_quantity<=0 or p_quantity>999999999999.99999999 or p_quantity<>round(p_quantity,8)))
 or p_value_usd is null or p_value_usd<0 or p_value_usd>999999999999.99 or p_value_usd<>round(p_value_usd,2)
 or p_date is null or p_date>(now() at time zone 'America/Sao_Paulo')::date or p_spent_usd is null or p_spent_usd<0 or p_spent_usd>999999999999.99 or p_spent_usd<>round(p_spent_usd,2)
 or (p_spent_usd>0 and (p_purchase_date is null or p_purchase_date>(now() at time zone 'America/Sao_Paulo')::date or p_date<p_purchase_date)) or (p_spent_usd=0 and p_purchase_date is not null)
 or p_request_key is null or length(p_request_key) not between 16 and 128 then raise exception 'Dados do investimento inválidos' using errcode='22023'; end if;
 select w.opening_usd,(w.created_at at time zone 'America/Sao_Paulo')::date into initial,wallet_date from public.foreign_wallets w where w.user_id=owner_id for update;
 if not found then raise exception 'Informe primeiro o saldo inicial em dólares' using errcode='22023'; end if;
 select * into existing from public.foreign_assets a where a.user_id=owner_id and a.request_key=p_request_key;
 if found then
   if existing.spent_usd=p_spent_usd and existing.purchase_date is not distinct from p_purchase_date and existing.name=trim(p_name) and existing.symbol is not distinct from nullif(trim(p_symbol),'') and existing.kind=p_kind and existing.quantity is not distinct from p_quantity and existing.initial_value_usd=p_value_usd and existing.initial_date=p_date then return existing.id; end if;
   raise exception 'Identificador já usado para outra operação' using errcode='23505';
 end if;
 if exists(select 1 from public.foreign_usd_movements m where m.user_id=owner_id and m.request_key=p_request_key) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_assets a where a.user_id=owner_id and a.archive_key=p_request_key) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_asset_valuations v where v.user_id=owner_id and v.request_key=p_request_key) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if p_spent_usd>0 then
  select max(m.effective_date) into latest_usd_adjustment from public.foreign_usd_movements m where m.user_id=owner_id and m.kind='adjust_usd';
  if p_purchase_date<wallet_date or (latest_usd_adjustment is not null and p_purchase_date<latest_usd_adjustment) then raise exception 'A data é anterior ao saldo inicial ou ao último ajuste em dólares' using errcode='22023'; end if;
  select initial+coalesce(sum(m.usd_delta),0) into balance from public.foreign_usd_movements m where m.user_id=owner_id;
  if balance<p_spent_usd then raise exception 'Saldo em dólares insuficiente para esta compra' using errcode='22023'; end if;
 end if;
 insert into public.foreign_assets(user_id,name,symbol,kind,quantity,current_value_usd,valuation_date,initial_value_usd,initial_date,spent_usd,purchase_date,request_key)
 values(owner_id,trim(p_name),nullif(trim(p_symbol),''),p_kind,p_quantity,p_value_usd,p_date,p_value_usd,p_date,p_spent_usd,p_purchase_date,p_request_key) returning id into new_id;
 insert into public.foreign_asset_valuations(user_id,asset_id,value_usd,valuation_date,request_key) values(owner_id,new_id,p_value_usd,p_date,p_request_key);
 if p_spent_usd>0 then insert into public.foreign_usd_movements(user_id,kind,usd_delta,asset_id,effective_date,request_key) values(owner_id,'buy_asset',-p_spent_usd,new_id,p_purchase_date,p_request_key); end if;
 return new_id;
end; $$;

create or replace function public.domus_update_foreign_asset_value(p_asset_id bigint,p_value_usd numeric,p_date date,p_request_key text)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare owner_id bigint:=public.ensure_current_domus_user(); existing public.foreign_asset_valuations%rowtype;
begin
 if p_value_usd is null or p_value_usd<0 or p_value_usd>999999999999.99 or p_value_usd<>round(p_value_usd,2) or p_date is null or p_date>(now() at time zone 'America/Sao_Paulo')::date or p_request_key is null or length(p_request_key) not between 16 and 128 then raise exception 'Valor ou data inválidos' using errcode='22023'; end if;
 perform 1 from public.foreign_assets a where a.id=p_asset_id and a.user_id=owner_id for update;
 if not found then raise exception 'Ativo não encontrado' using errcode='P0002'; end if;
 select * into existing from public.foreign_asset_valuations v where v.user_id=owner_id and v.request_key=p_request_key;
 if found then if existing.asset_id=p_asset_id and existing.value_usd=p_value_usd and existing.valuation_date=p_date then return; end if; raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_usd_movements m where m.user_id=owner_id and m.request_key=p_request_key) or exists(select 1 from public.foreign_assets a where a.user_id=owner_id and (a.request_key=p_request_key or a.archive_key=p_request_key)) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 update public.foreign_assets a set current_value_usd=p_value_usd,valuation_date=p_date where a.id=p_asset_id and a.user_id=owner_id and not a.archived and p_date>=a.valuation_date;
 if not found then raise exception 'Ativo não encontrado ou data anterior à última atualização' using errcode='22023'; end if;
 insert into public.foreign_asset_valuations(user_id,asset_id,value_usd,valuation_date,request_key) values(owner_id,p_asset_id,p_value_usd,p_date,p_request_key);
end; $$;

create or replace function public.domus_remove_foreign_asset(p_asset_id bigint,p_request_key text)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare owner_id bigint:=public.ensure_current_domus_user(); item public.foreign_assets%rowtype; original public.foreign_usd_movements%rowtype;
begin
 if p_request_key is null or length(p_request_key) not between 16 and 128 then raise exception 'Identificador inválido' using errcode='22023'; end if;
 perform 1 from public.foreign_wallets w where w.user_id=owner_id for update;
 if not found then raise exception 'Carteira não encontrada' using errcode='P0002'; end if;
 select * into item from public.foreign_assets a where a.id=p_asset_id and a.user_id=owner_id for update;
 if not found then raise exception 'Ativo não encontrado' using errcode='P0002'; end if;
 if item.archived then if item.archive_key=p_request_key then return; end if; raise exception 'Ativo já removido' using errcode='22023'; end if;
 if exists(select 1 from public.foreign_usd_movements m where m.user_id=owner_id and m.request_key=p_request_key) or exists(select 1 from public.foreign_assets a where a.user_id=owner_id and (a.request_key=p_request_key or a.archive_key=p_request_key)) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if exists(select 1 from public.foreign_asset_valuations v where v.user_id=owner_id and v.request_key=p_request_key) then raise exception 'Identificador já usado para outra operação' using errcode='23505'; end if;
 if item.spent_usd>0 then
   select * into original from public.foreign_usd_movements m where m.user_id=owner_id and m.asset_id=p_asset_id and m.kind='buy_asset';
   if not found then raise exception 'Compra do ativo não encontrada' using errcode='P0002'; end if;
   insert into public.foreign_usd_movements(user_id,kind,usd_delta,asset_id,effective_date,reversal_of,request_key)
     values(owner_id,'reverse_asset',-original.usd_delta,p_asset_id,(now() at time zone 'America/Sao_Paulo')::date,original.id,p_request_key);
 end if;
 update public.foreign_assets set archived=true,archive_key=p_request_key where id=p_asset_id and user_id=owner_id;
end; $$;

create or replace function public.domus_foreign_investments_snapshot()
returns jsonb language plpgsql stable security definer set search_path=public,pg_catalog as $$
declare owner_id bigint:=public.current_domus_user_id(); result jsonb;
begin
 if owner_id is null then raise exception 'Autenticação obrigatória' using errcode='42501'; end if;
 select jsonb_build_object('wallet',(select jsonb_build_object('openingUsd',w.opening_usd::text,'balanceUsd',(w.opening_usd+coalesce((select sum(m.usd_delta) from public.foreign_usd_movements m where m.user_id=owner_id),0))::text) from public.foreign_wallets w where w.user_id=owner_id),
 'assets',coalesce((select jsonb_agg(jsonb_build_object('id',a.id::text,'name',a.name,'symbol',a.symbol,'kind',a.kind,'quantity',a.quantity::text,'valueUsd',a.current_value_usd::text,'valuationDate',a.valuation_date,'spentUsd',a.spent_usd::text) order by a.id) from public.foreign_assets a where a.user_id=owner_id and not a.archived),'[]'::jsonb),
 'operations',coalesce((select jsonb_agg(jsonb_build_object('id',m.id::text,'kind',m.kind,'usdDelta',m.usd_delta::text,'brlDelta',m.brl_delta::text,'accountId',m.account_id::text,'assetId',m.asset_id::text,'confirmedUsd',m.confirmed_usd::text,'date',m.effective_date,'reversalOf',m.reversal_of::text,'reversed',exists(select 1 from public.foreign_usd_movements r where r.reversal_of=m.id)) order by m.id desc) from public.foreign_usd_movements m where m.user_id=owner_id),'[]'::jsonb)) into result;
 return result;
end; $$;
revoke all on function public.domus_create_foreign_wallet(numeric), public.domus_adjust_foreign_wallet(numeric,text), public.domus_buy_usd(bigint,numeric,numeric,date,text), public.domus_reverse_usd_purchase(bigint,text), public.domus_create_foreign_asset(text,text,text,numeric,numeric,date,numeric,date,text), public.domus_update_foreign_asset_value(bigint,numeric,date,text), public.domus_remove_foreign_asset(bigint,text), public.domus_foreign_investments_snapshot() from public,anon,authenticated;
grant execute on function public.domus_create_foreign_wallet(numeric), public.domus_adjust_foreign_wallet(numeric,text), public.domus_buy_usd(bigint,numeric,numeric,date,text), public.domus_reverse_usd_purchase(bigint,text), public.domus_create_foreign_asset(text,text,text,numeric,numeric,date,numeric,date,text), public.domus_update_foreign_asset_value(bigint,numeric,date,text), public.domus_remove_foreign_asset(bigint,text), public.domus_foreign_investments_snapshot() to authenticated;

-- Os mesmos saldos permanecem consistentes em contas, ajustes, alocações e retrato do motor.
create or replace function public.domus_adjust_financial_account(
  p_account_id bigint, p_confirmed_balance numeric, p_note text default null
) returns void language plpgsql security definer set search_path = public, pg_catalog as $$
declare owner_id bigint := public.ensure_current_domus_user(); initial_balance numeric; old_balance numeric;
begin
  if p_confirmed_balance is null or p_confirmed_balance <> round(p_confirmed_balance, 2)
     or abs(p_confirmed_balance) > 999999999999.99 then
    raise exception 'Informe um saldo válido com até duas casas decimais' using errcode = '22023';
  end if;
  if length(coalesce(p_note, '')) > 500 then raise exception 'Observação muito longa' using errcode = '22023'; end if;
  select a.opening_balance into initial_balance from public.financial_accounts a
    where a.id = p_account_id and a.user_id = owner_id for update;
  if not found then raise exception 'Conta não encontrada' using errcode = 'P0002'; end if;
  select initial_balance
    + coalesce((select sum(x.delta) from public.financial_account_adjustments x where x.account_id = p_account_id), 0)
    + coalesce((select sum(m.signed_amount) from public.financial_cash_movements m where m.account_id = p_account_id), 0)
    + coalesce((select sum(f.brl_delta) from public.foreign_usd_movements f where f.account_id = p_account_id and f.user_id = owner_id), 0)
    into old_balance;
  insert into public.financial_account_adjustments (account_id, delta, confirmed_balance, note)
    values (p_account_id, p_confirmed_balance - old_balance, p_confirmed_balance, nullif(trim(p_note), ''));
end;
$$;

create or replace function public.domus_financial_account_balances()
returns table (account_id bigint, name text, holder_name text, opening_date date, balance text, confirmed_at timestamptz)
language sql security definer set search_path = public, pg_catalog as $$
  with owner as (select public.ensure_current_domus_user() as id)
  select a.id, a.name, a.holder_name, a.opening_date,
    (a.opening_balance
      + coalesce((select sum(x.delta) from public.financial_account_adjustments x where x.account_id = a.id), 0)
      + coalesce((select sum(m.signed_amount) from public.financial_cash_movements m where m.account_id = a.id), 0)
      + coalesce((select sum(f.brl_delta) from public.foreign_usd_movements f where f.account_id = a.id and f.user_id = owner.id), 0))::text,
    greatest(a.created_at, coalesce((select max(x.created_at) from public.financial_account_adjustments x where x.account_id = a.id), a.created_at),
      coalesce((select max(m.created_at) from public.financial_cash_movements m where m.account_id = a.id), a.created_at),
      coalesce((select max(f.created_at) from public.foreign_usd_movements f where f.account_id = a.id and f.user_id = owner.id), a.created_at))
  from public.financial_accounts a cross join owner
  where a.user_id = owner.id order by a.id;
$$;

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
    + coalesce((select sum(m.signed_amount) from public.financial_cash_movements m where m.account_id=p_account_id and m.user_id=owner_id),0)
    + coalesce((select sum(f.brl_delta) from public.foreign_usd_movements f where f.account_id=p_account_id and f.user_id=owner_id),0) into available;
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

create or replace function public.domus_financial_snapshot_v1()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_catalog
as $$
declare
  owner_id bigint := public.current_domus_user_id();
  result jsonb;
begin
  if owner_id is null then
    raise exception 'Autenticação obrigatória' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'version', 1, 'capturedAt', statement_timestamp(),
    'referenceDate', (statement_timestamp() at time zone 'America/Sao_Paulo')::date,
    'accounts', coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id::text, 'name', a.name, 'holder', a.holder_name,
      'openingDate', a.opening_date, 'confirmedAt', greatest(a.created_at,
        coalesce((select max(x.created_at) from public.financial_account_adjustments x where x.account_id = a.id), a.created_at),
        coalesce((select max(m.created_at) from public.financial_cash_movements m where m.account_id = a.id), a.created_at),
        coalesce((select max(f.created_at) from public.foreign_usd_movements f where f.account_id = a.id and f.user_id = owner_id), a.created_at)),
      'balance', (a.opening_balance + coalesce((select sum(x.delta) from public.financial_account_adjustments x where x.account_id = a.id), 0)
        + coalesce((select sum(m.signed_amount) from public.financial_cash_movements m where m.account_id = a.id and m.user_id = owner_id), 0)
        + coalesce((select sum(f.brl_delta) from public.foreign_usd_movements f where f.account_id = a.id and f.user_id = owner_id), 0))::text
    ) order by a.id) from public.financial_accounts a where a.user_id = owner_id), '[]'::jsonb),
    'incomes', coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id::text, 'description', i.description, 'value', i.value::text, 'startDate', i.start_date,
      'endDate', i.end_date, 'frequency', i.frequency, 'recurring', i.recurring, 'category', i.category
    ) order by i.id) from public.income i where i.user_id = owner_id), '[]'::jsonb),
    'incomeOverrides', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x.id::text, 'incomeId', x.income_id::text, 'month', x.source_month, 'value', x.value::text
    ) order by x.id) from public.income_monthly_overrides x where x.user_id = owner_id), '[]'::jsonb),
    'expenses', coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id::text, 'description', o.description, 'value', o.value::text, 'startDate', o.start_date,
      'frequency', o.frequency, 'durationInMonths', o.duration_in_months, 'category', o.category,
      'paymentType', o.payment_type, 'cardId', o.credit_card_id::text, 'plannedAccountId', o.planned_account_id::text,
      'purchaseAt', o.purchase_at, 'installmentTotal', o.installment_total::text,
      'legacyPaid', o.paid, 'origin', o.origin, 'reviewed', o.reviewed
    ) order by o.id) from public.outgoing o where o.user_id = owner_id), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id::text, 'brand', c.brand, 'nickname', c.nickname, 'lastFourDigits', c.last_four_digits,
      'active', c.active, 'closingDay', c.statement_closing_day, 'dueDay', c.due_day
    ) order by c.id) from public.credit_cards c where c.user_id = owner_id), '[]'::jsonb),
    'statements', coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id::text, 'cardId', s.credit_card_id::text, 'month', s.statement_month,
      'bankTotal', s.bank_total::text, 'calculatedTotal', s.calculated_total::text,
      'reconciliationStatus', s.reconciliation_status, 'paymentStatus', s.payment_status
    ) order by s.id) from public.credit_card_statements s join public.credit_cards c on c.id = s.credit_card_id where c.user_id = owner_id), '[]'::jsonb),
    'movements', coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id::text, 'accountId', m.account_id::text, 'kind', m.kind,
      'amount', m.amount::text, 'signedAmount', m.signed_amount::text, 'date', m.effective_date,
      'month', m.source_month, 'incomeId', m.income_id::text, 'expenseId', m.outgoing_id::text,
      'cardId', m.credit_card_id::text, 'reversalOf', m.reversal_of::text
    ) order by m.id) from public.financial_cash_movements m join public.financial_accounts a on a.id = m.account_id
      where m.user_id = owner_id and a.user_id = owner_id), '[]'::jsonb) || coalesce((select jsonb_agg(jsonb_build_object(
      'id', 'fx:' || f.id::text, 'accountId', f.account_id::text, 'kind', 'foreign_exchange',
      'amount', abs(f.brl_delta)::text, 'signedAmount', f.brl_delta::text, 'date', f.effective_date,
      'month', null, 'incomeId', null, 'expenseId', null, 'cardId', null, 'reversalOf', null
    ) order by f.id) from public.foreign_usd_movements f join public.financial_accounts a on a.id=f.account_id
      where f.user_id=owner_id and a.user_id=owner_id and f.brl_delta is not null), '[]'::jsonb),
    'legacyPaymentStatuses', coalesce((select jsonb_agg(jsonb_build_object(
      'expenseId', p.outgoing_id::text, 'month', p.year_month, 'paid', p.paid
    ) order by p.outgoing_id, p.year_month) from public.payment_status p join public.outgoing o on o.id = p.outgoing_id where o.user_id = owner_id), '[]'::jsonb),
    'investments', coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id::text, 'description', i.description, 'value', i.value::text, 'startDate', i.start_date,
      'endDate', i.end_date, 'type', i.type_investments, 'legacyExpectedReturn', i.expected_return::text
    ) order by i.id) from public.investments i where i.user_id = owner_id), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
commit;
