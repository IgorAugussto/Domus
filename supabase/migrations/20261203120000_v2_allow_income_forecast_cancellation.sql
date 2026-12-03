-- Zero cancels the forecast for one month. Actual cash movements stay intact.
begin;

alter table public.income_monthly_overrides
  drop constraint income_monthly_overrides_value_check,
  add constraint income_monthly_overrides_value_check check (value >= 0);

create or replace function public.domus_set_income_month_value(p_income_id bigint, p_source_month date, p_value numeric, p_request_key text)
returns void language plpgsql security definer set search_path = public, pg_catalog as $$
declare owner_id bigint := public.ensure_current_domus_user(); existing public.income_monthly_overrides%rowtype;
begin
  if p_value is null or p_value < 0 or p_value <> round(p_value, 2) or p_value > 999999999999.99 then
    raise exception 'Informe um valor igual ou maior que zero com até duas casas decimais' using errcode = '22023';
  end if;
  if p_request_key is null or length(p_request_key) not between 16 and 128 then raise exception 'Identificador da solicitação inválido' using errcode = '22023'; end if;
  perform 1 from public.income i where i.id = p_income_id and i.user_id = owner_id for update;
  if not found then raise exception 'Receita não encontrada' using errcode = 'P0002'; end if;
  perform public.domus_income_month_value(p_income_id, p_source_month);
  select * into existing from public.income_monthly_overrides x where x.user_id = owner_id and x.request_key = p_request_key;
  if found then
    if existing.income_id = p_income_id and existing.source_month = p_source_month and existing.value = p_value then return; end if;
    raise exception 'Identificador já usado para outro ajuste' using errcode = '23505';
  end if;
  insert into public.income_monthly_overrides(user_id, income_id, source_month, value, request_key)
    values (owner_id, p_income_id, p_source_month, p_value, p_request_key);
end;
$$;

commit;
