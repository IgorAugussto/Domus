import { useEffect, useState } from 'react';
import { buildCashForecast } from '../../../../shared/financial-intelligence/forecast';
import { type CapturedFinancialSnapshotV1 } from '../../../../shared/financial-intelligence';
import { financialAccountService } from '../service/financialAccountService';
import { Card, CardContent, CardHeader, CardTitle } from '../ui-components/card';

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
const date = (value: string) => value.split('-').reverse().join('/');

export function CashForecastCard() {
  const [snapshot,setSnapshot] = useState<CapturedFinancialSnapshotV1 | null>(null);
  const [error,setError] = useState(false);
  useEffect(() => { let active = true; financialAccountService.snapshot().then(value => { if(active) setSnapshot(value); }).catch(() => { if(active) setError(true); }); return () => { active = false; }; }, []);
  let forecast: ReturnType<typeof buildCashForecast> | null = null;
  try { if (snapshot) forecast = buildCashForecast(snapshot); } catch { /* Render the unavailable state. */ }
  const withIncome = forecast?.withIncome, withoutIncome = forecast?.withoutIncome;
  return <Card><CardHeader><CardTitle>Projeção de caixa</CardTitle></CardHeader><CardContent className="space-y-4">
    {error || (snapshot && !forecast) ? <p>Não foi possível montar a projeção. Confira seus lançamentos e tente novamente.</p> : !snapshot ? <p>Carregando projeção...</p> : !withIncome || !withoutIncome ? <p>Cadastre uma conta com saldo para começar a projetar.</p> : <>
      <p className="text-sm text-muted-foreground">Estimativa de {date(snapshot.referenceDate)} até {date(forecast!.endDate)}, incluindo faturas. Os valores dependem dos dados cadastrados.</p>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border p-3"><p className="text-sm text-muted-foreground">Saldo registrado hoje</p><strong>{money(withIncome.initialBalance)}</strong></div>
        <div className="rounded-xl border p-3"><p className="text-sm text-muted-foreground">Após despesas, sem novas receitas</p><strong>{money(withoutIncome.projectedBalance)}</strong></div>
        <div className="rounded-xl border p-3"><p className="text-sm text-muted-foreground">Com receitas previstas</p><strong>{money(withIncome.projectedBalance)}</strong></div>
      </div>
      <p className="text-sm">Menor saldo estimado com receitas: <strong>{money(withIncome.minimumBalance)}</strong> em {date(withIncome.minimumDate)}.</p>
      <div><p className="font-semibold">Por conta</p><p className="text-sm text-muted-foreground">A projeção por conta inclui somente movimentos com conta definida.</p>{withIncome.byAccount.map(account => <p className="text-sm" key={account.accountId}>{snapshot.accounts.status !== 'unavailable' ? snapshot.accounts.items.find(item=>item.id===account.accountId)?.name ?? 'Conta' : 'Conta'}: {money(account.initialBalance)} agora · {money(account.projectedBalance)} estimados</p>)}</div>
      {withIncome.entries.length > 0 && <div><p className="font-semibold">Próximos valores considerados</p>{withIncome.entries.slice(0,12).map(entry=><p className="text-sm" key={entry.id}>{date(entry.date)} · {entry.kind==='income_expected'?'Receita prevista':entry.kind==='statement_due'?'Fatura':'Despesa prevista'} · {money(entry.remaining)}</p>)}{withIncome.entries.length>12 && <p className="text-sm text-muted-foreground">Exibindo 12 de {withIncome.entries.length} valores considerados.</p>}</div>}
      <div className="rounded-xl border p-3 text-sm" style={{borderColor:'var(--financial-trust)',color:'var(--card-foreground)'}}><strong>Projeção parcial</strong><p>Revise os dados antes de tomar decisões. {withIncome.warnings.join(' ')}</p></div>
    </>}
  </CardContent></Card>;
}
