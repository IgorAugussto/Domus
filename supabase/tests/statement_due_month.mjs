// Banco isolado, com schema mínimo; não executar contra banco remoto.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
if (!process.env.PGLITE_MODULE) throw new Error('Set PGLITE_MODULE');
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db = new PGlite();
try {
  await db.exec(`create role authenticated;
    create table public.credit_cards (id bigint primary key, user_id bigint, active boolean, statement_closing_day smallint, due_day smallint);
    create table public.outgoing (id bigint primary key, user_id bigint, credit_card_id bigint, payment_type varchar, description varchar, value numeric, start_date date, duration_in_months integer, purchase_at timestamptz, frequency varchar, category varchar);
    create table public.income (user_id bigint, value numeric, recurring boolean, start_date date, end_date date, frequency varchar);
    create table public.investments (user_id bigint, value numeric, expected_return numeric, start_date date, end_date date);
    create table public.payment_status (outgoing_id bigint, year_month varchar, paid boolean, created_at timestamptz, updated_at timestamptz, unique(outgoing_id,year_month));
    create function public.ensure_current_domus_user() returns bigint language plpgsql stable as $$ begin if nullif(current_setting('test.owner', true), '') is null then raise exception 'Autenticação obrigatória'; end if; return current_setting('test.owner')::bigint; end $$;
    select set_config('test.owner', '1', false);
    insert into credit_cards values (1,1,true,7,14);
  `);
  await db.exec(await readFile('supabase/migrations/20261126123000_v2_annual_expenses.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20261203110000_v2_statement_due_month.sql', 'utf8'));
  await db.exec(`insert into outgoing (id,user_id,credit_card_id,payment_type,description,value,start_date,duration_in_months,frequency) values
    (1,1,1,'Cartão de Crédito','before',10,'2026-11-06',1,'One-time'),
    (2,1,1,'Cartão de Crédito','start',20,'2026-11-07',1,'One-time'),
    (3,1,1,'Cartão de Crédito','end',30,'2026-12-06',1,'One-time'),
    (4,1,1,'Cartão de Crédito','next',40,'2026-12-07',1,'One-time');`);
  for (const [month, ids] of [['2026-11',[1]],['2026-12',[2,3]],['2027-01',[4]]]) {
    const items=(await db.query('select outgoing_id::int as id from domus_card_statement_items(1,$1) order by outgoing_id',[month+'-01'])).rows;
    assert.deepEqual(items.map(x=>x.id),ids);
    const payments=(await db.query('select outgoing_id::int as id from domus_monthly_payments($1) order by outgoing_id',[month])).rows;
    assert.deepEqual(payments.map(x=>x.id),ids);
  }
  await db.exec('update credit_cards set statement_closing_day=25,due_day=5 where id=1');
  assert.deepEqual((await db.query("select outgoing_id::int as id from domus_card_statement_items(1,'2027-01-01') order by outgoing_id")).rows.map(x=>x.id),[3,4]);
  console.log('OK: mês do vencimento também quando fechamento e vencimento estão em meses diferentes');
  console.log('OK: início inclusivo, fim exclusivo e paridade com Pagamentos');
} finally { await db.close(); }
