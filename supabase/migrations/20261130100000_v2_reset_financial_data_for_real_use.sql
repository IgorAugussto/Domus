-- Limpeza aprovada para iniciar o uso real do Domus.
-- Remove dados financeiros e operacionais do usuário; preserva identidade,
-- autenticação, schema, políticas, funções e preferências de planejamento.
begin;

delete from public.financial_cash_movements;
delete from public.foreign_asset_valuations;
delete from public.foreign_usd_movements;
delete from public.foreign_assets;
delete from public.foreign_wallets;
delete from public.financial_account_adjustments;
delete from public.financial_allocations;
delete from public.financial_goals;
delete from public.income_monthly_overrides;
delete from public.payment_status;
delete from public.notification_events;
delete from public.credit_card_statements;
delete from public.card_aliases;
delete from public.import_jobs;
delete from public.outgoing;
delete from public.income;
delete from public.investments;
delete from public.credit_cards;
delete from public.financial_accounts;

commit;
