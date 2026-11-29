import { type CapturedFinancialSnapshotV1 } from './index';
import { projectCashFlow } from './cashflow';
import { plannedFromSnapshot } from './planned';

/** Six calendar months, including the month of the snapshot. */
export function buildCashForecast(snapshot: CapturedFinancialSnapshotV1, stress?: { incomeReductionPercent: number; expenseIncreasePercent: number }) {
  const year = Number(snapshot.referenceDate.slice(0,4)), month = Number(snapshot.referenceDate.slice(5,7));
  const end = new Date(Date.UTC(year, month + 5, 0));
  const endDate = `${end.getUTCFullYear()}-${String(end.getUTCMonth()+1).padStart(2,'0')}-${String(end.getUTCDate()).padStart(2,'0')}`;
  const planned = plannedFromSnapshot(snapshot,endDate);
  // The snapshot marks its combined event set partial because planned events are not yet generated;
  // its movements themselves were returned together, without a row limit, by the snapshot RPC.
  const actualMovements = snapshot.events.status === 'partial' && snapshot.events.reason === 'Movimentações reais carregadas; eventos previstos ainda não foram gerados.'
    ? {status:'complete' as const, items:snapshot.events.items}
    : snapshot.events;
  const base = {referenceDate:snapshot.referenceDate,endDate,accounts:snapshot.accounts,planned,actualMovements,stress};
  return { endDate, withoutIncome:projectCashFlow({...base,includeExpectedIncome:false}), withIncome:projectCashFlow({...base,includeExpectedIncome:true}) };
}
