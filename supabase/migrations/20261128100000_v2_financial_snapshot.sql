-- Captura somente leitura, consistente por instrução, sem limite de 200 movimentos.
begin;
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
        coalesce((select max(m.created_at) from public.financial_cash_movements m where m.account_id = a.id), a.created_at)),
      'balance', (a.opening_balance + coalesce((select sum(x.delta) from public.financial_account_adjustments x where x.account_id = a.id), 0)
        + coalesce((select sum(m.signed_amount) from public.financial_cash_movements m where m.account_id = a.id and m.user_id = owner_id), 0))::text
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
      where m.user_id = owner_id and a.user_id = owner_id), '[]'::jsonb),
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
revoke all on function public.domus_financial_snapshot_v1() from public, anon, authenticated;
grant execute on function public.domus_financial_snapshot_v1() to authenticated;
commit;
