// Teste somente em banco temporário com usuários e saldos fictícios.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db = new PGlite();
try {
  await db.exec(`create role authenticated; create role anon;
 create table public.users(id bigint primary key); insert into public.users values(1),(2);
 create function public.current_domus_user_id() returns bigint language sql stable as $$select nullif(current_setting('test.owner',true),'')::bigint$$;
 create function public.ensure_current_domus_user() returns bigint language plpgsql stable as $$begin if public.current_domus_user_id() is null then raise exception 'Autenticação obrigatória'; end if; return public.current_domus_user_id(); end$$;
 grant execute on function public.current_domus_user_id() to authenticated;
 create table public.financial_accounts(id bigint primary key,user_id bigint,name text,holder_name text,opening_date date,opening_balance numeric,created_at timestamptz default now());
 create table public.financial_account_adjustments(account_id bigint,delta numeric,confirmed_balance numeric,note text,created_at timestamptz default now());
 create table public.financial_cash_movements(id bigint,user_id bigint,account_id bigint,kind text,amount numeric,signed_amount numeric,effective_date date,source_month date,income_id bigint,outgoing_id bigint,credit_card_id bigint,reversal_of bigint,created_at timestamptz default now());
 create table public.income(id bigint,user_id bigint,description text,value numeric,start_date date,end_date date,frequency text,recurring boolean,category text);
 create table public.income_monthly_overrides(id bigint,income_id bigint,user_id bigint,source_month date,value numeric);
 create table public.outgoing(id bigint,user_id bigint,description text,value numeric,start_date date,frequency text,duration_in_months int,category text,payment_type text,credit_card_id bigint,planned_account_id bigint,purchase_at timestamptz,installment_total numeric,paid boolean,origin text,reviewed boolean);
 create table public.credit_cards(id bigint,user_id bigint,brand text,nickname text,last_four_digits text,active boolean,statement_closing_day int,due_day int);
 create table public.credit_card_statements(id bigint,credit_card_id bigint,statement_month date,bank_total numeric,calculated_total numeric,reconciliation_status text,payment_status text);
 create table public.payment_status(outgoing_id bigint,year_month text,paid boolean);
 create table public.investments(id bigint,user_id bigint,description text,value numeric,start_date date,end_date date,type_investments text,expected_return numeric);
 insert into financial_accounts(id,user_id,name,holder_name,opening_date,opening_balance) values(1,1,'Conta','Pessoa',current_date,1000),(2,2,'Outra','Pessoa',current_date,200);
 `);
  await db.exec(
    await readFile(
      "supabase/migrations/20261129100000_v2_financial_policy.sql",
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      "supabase/migrations/20261129110000_v2_foreign_investments.sql",
      "utf8",
    ),
  );
  await db.exec(
    "set role authenticated; select set_config('test.owner','1',false)",
  );
  await db.query("select public.domus_create_foreign_wallet(0)");
  await db.query("select public.domus_create_foreign_wallet(0)");
  assert.equal(
    Number(
      (
        await db.query(
          "select balance from public.domus_financial_account_balances()",
        )
      ).rows[0].balance,
    ),
    1000,
  );
  await assert.rejects(
    () => db.query("select public.domus_create_foreign_wallet(5)"),
    /já foi definido/,
  );
  await assert.rejects(
    () =>
      db.query(
        "select public.domus_buy_usd(1,10,1,(now() at time zone 'America/Sao_Paulo')::date-1,'buy-usd-old-request1')",
      ),
    /anterior/,
  );
  const id = (
    await db.query(
      "select public.domus_buy_usd(1,550,100,current_date,'buy-usd-request-0001') as id",
    )
  ).rows[0].id;
  assert.equal(
    (
      await db.query(
        "select public.domus_buy_usd(1,550,100,current_date,'buy-usd-request-0001') as id",
      )
    ).rows[0].id,
    id,
  );
  let result = (
    await db.query(
      "select public.domus_foreign_investments_snapshot() as result",
    )
  ).rows[0].result;
  assert.equal(result.wallet.balanceUsd, "100.00");
  assert.equal(
    Number(
      (
        await db.query(
          "select balance from public.domus_financial_account_balances()",
        )
      ).rows[0].balance,
    ),
    450,
  );
  const financial = (
    await db.query("select public.domus_financial_snapshot_v1() as result")
  ).rows[0].result;
  assert.equal(Number(financial.accounts[0].balance), 450);
  assert.equal(financial.movements[0].kind, "foreign_exchange");
  assert.equal(Number(financial.movements[0].signedAmount), -550);
  await assert.rejects(
    () =>
      db.query(
        "select public.domus_set_financial_allocation(1,'reserve',null,451)",
      ),
    /excede/,
  );
  await assert.rejects(
    () => db.query("select public.domus_create_foreign_asset('Fundo','ABC','etf',1,60,current_date-1,60,current_date,'invalid-asset-date-01')"),
    /inválidos/,
  );
  const asset = (
    await db.query(
      "select public.domus_create_foreign_asset('Fundo','ABC','etf',1,60,current_date,60,current_date,'asset-request-000001') as id",
    )
  ).rows[0].id;
  assert.equal(
    (
      await db.query(
        "select public.domus_create_foreign_asset('Fundo','ABC','etf',1,60,current_date,60,current_date,'asset-request-000001') as id",
      )
    ).rows[0].id,
    asset,
  );
  await db.query(
    "select public.domus_update_foreign_asset_value($1,70,current_date,'valuation-request-01')",
    [asset],
  );
  await db.query(
    "select public.domus_update_foreign_asset_value($1,70,current_date,'valuation-request-01')",
    [asset],
  );
  assert.equal(
    Number(
      (
        await db.query(
          "select count(*) as n from public.foreign_asset_valuations where asset_id=$1",
          [asset],
        )
      ).rows[0].n,
    ),
    2,
  );
  assert.equal(
    (
      await db.query(
        "select public.domus_create_foreign_asset('Fundo','ABC','etf',1,60,current_date,60,current_date,'asset-request-000001') as id",
      )
    ).rows[0].id,
    asset,
  );
  const old = (
    await db.query(
      "select public.domus_create_foreign_asset('Anterior',null,'stock',null,25,current_date,0,null,'asset-existing-00001') as id",
    )
  ).rows[0].id;
  assert.equal(
    (
      await db.query(
        "select public.domus_create_foreign_asset('Anterior',null,'stock',null,25,current_date,0,null,'asset-existing-00001') as id",
      )
    ).rows[0].id,
    old,
  );
  result = (
    await db.query(
      "select public.domus_foreign_investments_snapshot() as result",
    )
  ).rows[0].result;
  assert.equal(result.wallet.balanceUsd, "40.00");
  assert.equal(result.assets.length, 2);
  assert.equal(result.assets[0].valueUsd, "70.00");
  await assert.rejects(
    () =>
      db.query(
        "select public.domus_reverse_usd_purchase($1,'reverse-usd-request-01')",
        [id],
      ),
    /insuficiente/,
  );
  await db.query(
    "select public.domus_remove_foreign_asset($1,'remove-old-asset-0001')",
    [old],
  );
  assert.equal(
    (
      await db.query(
        "select public.domus_foreign_investments_snapshot() as result",
      )
    ).rows[0].result.wallet.balanceUsd,
    "40.00",
  );
  await db.query(
    "select public.domus_remove_foreign_asset($1,'remove-new-asset-0001')",
    [asset],
  );
  await db.query(
    "select public.domus_remove_foreign_asset($1,'remove-new-asset-0001')",
    [asset],
  );
  assert.equal(
    (
      await db.query(
        "select public.domus_foreign_investments_snapshot() as result",
      )
    ).rows[0].result.wallet.balanceUsd,
    "100.00",
  );
  await db.query(
    "select public.domus_reverse_usd_purchase($1,'reverse-usd-request-01')",
    [id],
  );
  assert.equal(
    Number(
      (
        await db.query(
          "select balance from public.domus_financial_account_balances()",
        )
      ).rows[0].balance,
    ),
    1000,
  );
  await db.query("select public.domus_adjust_financial_account(1,500,null)");
  assert.equal(
    Number(
      (
        await db.query(
          "select balance from public.domus_financial_account_balances()",
        )
      ).rows[0].balance,
    ),
    500,
  );
  const extra = (
    await db.query(
      "select public.domus_buy_usd(1,50,10,current_date,'buy-usd-request-0002') as id",
    )
  ).rows[0].id;
  const reverse = (
    await db.query(
      "select public.domus_reverse_usd_purchase($1,'reverse-usd-request-02') as id",
      [extra],
    )
  ).rows[0].id;
  assert.equal(
    (
      await db.query(
        "select public.domus_reverse_usd_purchase($1,'reverse-usd-request-02') as id",
        [extra],
      )
    ).rows[0].id,
    reverse,
  );
  assert.equal(
    Number(
      (
        await db.query(
          "select balance from public.domus_financial_account_balances()",
        )
      ).rows[0].balance,
    ),
    500,
  );
  assert.equal(
    (
      await db.query(
        "select public.domus_foreign_investments_snapshot() as result",
      )
    ).rows[0].result.wallet.balanceUsd,
    "0.00",
  );
  const adjustment = (
    await db.query(
      "select public.domus_adjust_foreign_wallet(25,'adjust-usd-request-01') as id",
    )
  ).rows[0].id;
  assert.equal(
    (
      await db.query(
        "select public.domus_adjust_foreign_wallet(25,'adjust-usd-request-01') as id",
      )
    ).rows[0].id,
    adjustment,
  );
  assert.equal(
    (
      await db.query(
        "select public.domus_foreign_investments_snapshot() as result",
      )
    ).rows[0].result.wallet.balanceUsd,
    "25.00",
  );
  assert.equal(
    Number(
      (
        await db.query(
          "select balance from public.domus_financial_account_balances()",
        )
      ).rows[0].balance,
    ),
    500,
  );
  await assert.rejects(
    () =>
      db.query(
        "select public.domus_create_foreign_asset('Anterior',null,'stock',null,10,(now() at time zone 'America/Sao_Paulo')::date-1,10,(now() at time zone 'America/Sao_Paulo')::date-1,'asset-older-request01')",
      ),
    /anterior/,
  );
  await db.exec("select set_config('test.owner','2',false)");
  assert.equal(
    (
      await db.query(
        "select public.domus_foreign_investments_snapshot() as result",
      )
    ).rows[0].result.wallet,
    null,
  );
  await assert.rejects(
    () =>
      db.query(
        "select public.domus_buy_usd(1,10,1,current_date,'other-user-request-01')",
      ),
    /Conta não encontrada/,
  );
  await db.exec("reset role; set role anon");
  await assert.rejects(
    () => db.query("select public.domus_foreign_investments_snapshot()"),
    /permission denied/,
  );
  console.log(
    "OK: câmbio, histórico, patrimônio estrangeiro, saldos e isolamento",
  );
} finally {
  await db.close();
}
