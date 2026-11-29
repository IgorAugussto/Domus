import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { buildCashForecast } from '../../shared/financial-intelligence/forecast';
import { type CapturedFinancialSnapshotV1 } from '../../shared/financial-intelligence';
import { financialAccountService } from '../services/financialAccountService';
import { Card, CardContent, CardHeader, CardTitle } from './ui/Card';

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const date = (value: string) => value.split('-').reverse().join('/');

export function CashForecastCard() {
  const [snapshot,setSnapshot] = useState<CapturedFinancialSnapshotV1 | null>(null);
  const [error,setError] = useState(false);
  useFocusEffect(useCallback(() => { let active=true; financialAccountService.snapshot().then(value=>{if(active){setSnapshot(value);setError(false);}}).catch(()=>{if(active)setError(true);}); return ()=>{active=false;}; },[]));
  let forecast: ReturnType<typeof buildCashForecast> | null = null;
  try { if (snapshot) forecast=buildCashForecast(snapshot); } catch { /* Show unavailable state below. */ }
  const withIncome=forecast?.withIncome, withoutIncome=forecast?.withoutIncome;
  return <Card><CardHeader><CardTitle>Projeção de caixa</CardTitle></CardHeader><CardContent className="gap-3">
    {error || (snapshot && !forecast) ? <Text className="text-cardForeground dark:text-cardForegroundDark">Não foi possível montar a projeção. Confira seus lançamentos e tente novamente.</Text> : !snapshot ? <Text className="text-cardForeground dark:text-cardForegroundDark">Carregando projeção...</Text> : !withIncome || !withoutIncome ? <Text className="text-cardForeground dark:text-cardForegroundDark">Cadastre uma conta com saldo para começar a projetar.</Text> : <>
      <Text className="text-sm text-mutedForeground dark:text-mutedForegroundDark">Estimativa de {date(snapshot.referenceDate)} até {date(forecast!.endDate)}, incluindo faturas. Os valores dependem dos dados cadastrados.</Text>
      <View className="gap-2"><Text className="text-cardForeground dark:text-cardForegroundDark">Saldo registrado hoje: <Text className="font-bold">{money(withIncome.initialBalance)}</Text></Text><Text className="text-cardForeground dark:text-cardForegroundDark">Após despesas, sem novas receitas: <Text className="font-bold">{money(withoutIncome.projectedBalance)}</Text></Text><Text className="text-cardForeground dark:text-cardForegroundDark">Com receitas previstas: <Text className="font-bold">{money(withIncome.projectedBalance)}</Text></Text></View>
      <Text className="text-sm text-cardForeground dark:text-cardForegroundDark">Menor saldo estimado com receitas: {money(withIncome.minimumBalance)} em {date(withIncome.minimumDate)}.</Text>
      <View><Text className="font-semibold text-cardForeground dark:text-cardForegroundDark">Por conta</Text><Text className="text-sm text-mutedForeground dark:text-mutedForegroundDark">A projeção por conta inclui somente movimentos com conta definida.</Text>{withIncome.byAccount.map(account=><Text className="text-sm text-cardForeground dark:text-cardForegroundDark" key={account.accountId}>{snapshot.accounts.status!=='unavailable'?snapshot.accounts.items.find(item=>item.id===account.accountId)?.name??'Conta':'Conta'}: {money(account.initialBalance)} agora · {money(account.projectedBalance)} estimados</Text>)}</View>
      {withIncome.entries.length>0 && <View><Text className="font-semibold text-cardForeground dark:text-cardForegroundDark">Próximos valores considerados</Text>{withIncome.entries.slice(0,12).map(entry=><Text className="text-sm text-cardForeground dark:text-cardForegroundDark" key={entry.id}>{date(entry.date)} · {entry.kind==='income_expected'?'Receita prevista':entry.kind==='statement_due'?'Fatura':'Despesa prevista'} · {money(entry.remaining)}</Text>)}{withIncome.entries.length>12 && <Text className="text-sm text-mutedForeground dark:text-mutedForegroundDark">Exibindo 12 de {withIncome.entries.length} valores considerados.</Text>}</View>}
      <View className="rounded-xl border border-border p-3 dark:border-borderDark"><Text className="font-semibold text-cardForeground dark:text-cardForegroundDark">Projeção parcial</Text><Text className="text-sm text-cardForeground dark:text-cardForegroundDark">Revise os dados antes de tomar decisões. {withIncome.warnings.join(' ')}</Text></View>
    </>}
  </CardContent></Card>;
}
