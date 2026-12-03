import { sumCentavos, type Centavos, type CapturedFinancialSnapshotV1 } from './index';
import { type CashProjection } from './cashflow';
import { projectCashFlow } from './cashflow';
import { plannedFromSnapshot } from './planned';

/** Six calendar months, including the month of the snapshot. */
export function buildCashForecast(snapshot: CapturedFinancialSnapshotV1, stress?: { incomeReductionPercent: number; expenseIncreasePercent: number }, budget?: { currentMonth: Centavos; futureMonth: Centavos }) {
  const year = Number(snapshot.referenceDate.slice(0,4)), month = Number(snapshot.referenceDate.slice(5,7));
  const end = new Date(Date.UTC(year, month + 5, 0));
  const endDate = `${end.getUTCFullYear()}-${String(end.getUTCMonth()+1).padStart(2,'0')}-${String(end.getUTCDate()).padStart(2,'0')}`;
  const planned = plannedFromSnapshot(snapshot,endDate);
  if (budget && planned.status !== 'unavailable') {
    if (![budget.currentMonth,budget.futureMonth].every(value=>Number.isSafeInteger(value)&&value>=0)) throw new Error('Orçamento inválido.');
    const estimates = Array.from({length:6},(_,index)=>{
      const day = new Date(Date.UTC(year,month-1+index,1)).toISOString().slice(0,10);
      return {id:`budget:${day}`,kind:'expense_due' as const,sourceId:'budget-estimate',sourceMonth:day,
        date:index===0?snapshot.referenceDate:day,accountId:null,amount:index===0?budget.currentMonth:budget.futureMonth};
    }).filter(item=>item.amount>0);
    planned.items = [...planned.items,...estimates];
  }
  // The snapshot marks its combined event set partial because planned events are not yet generated;
  // its movements themselves were returned together, without a row limit, by the snapshot RPC.
  const actualMovements = snapshot.events.status === 'partial' && snapshot.events.reason === 'Movimentações reais carregadas; eventos previstos ainda não foram gerados.'
    ? {status:'complete' as const, items:snapshot.events.items}
    : snapshot.events;
  const base = {referenceDate:snapshot.referenceDate,endDate,accounts:snapshot.accounts,planned,actualMovements,stress};
  return { endDate, withoutIncome:projectCashFlow({...base,includeExpectedIncome:false}), withIncome:projectCashFlow({...base,includeExpectedIncome:true}) };
}

/** Monthly totals are remaining flows from the snapshot, never past transactions. */
export function summarizeCashForecast(projection: CashProjection, referenceDate: string, endDate: string) {
  const sum = (values: number[]) => {
    const value = sumCentavos(values as Centavos[]);
    if (value===null) throw new Error('Total fora do limite seguro.');
    return value;
  };
  const start = new Date(`${referenceDate.slice(0,7)}-01T12:00:00Z`);
  let balance = projection.initialBalance;
  const months: {month:string;opening:Centavos;income:Centavos;commitments:Centavos;budget:Centavos;closing:Centavos}[] = [];
  while (start.toISOString().slice(0,10)<=endDate) {
    const month = start.toISOString().slice(0,7);
    const entries=projection.entries.filter(entry=>entry.date.slice(0,7)===month);
    const income=sum(entries.filter(entry=>entry.kind==='income_expected').map(entry=>entry.remaining));
    const commitments=sum(entries.filter(entry=>entry.kind!=='income_expected'&&entry.sourceId!=='budget-estimate').map(entry=>entry.remaining));
    const budget=sum(entries.filter(entry=>entry.sourceId==='budget-estimate').map(entry=>entry.remaining));
    const closing=sum([balance,income,-commitments,-budget]);
    months.push({month,opening:balance,income,commitments,budget,closing});
    balance=closing;start.setUTCMonth(start.getUTCMonth()+1);
  }
  return months;
}

export type CashForecastChartSource = {
  referenceDate: string;
  endDate: string;
  projection: CashProjection;
  months: ReturnType<typeof summarizeCashForecast>;
};

export function cashForecastChartData(source: CashForecastChartSource | null, year: number, month?: string) {
  const points: { period: string; income: number | null; expenses: number | null }[] = [];
  if (!month) {
    for (let index = 1; index <= 12; index++) {
      const period = `${year}-${String(index).padStart(2, '0')}`;
      const totals = source?.months.find(row => row.month === period);
      points.push({
        period,
        income: totals ? totals.income / 100 : null,
        expenses: totals ? (totals.commitments + totals.budget) / 100 : null,
      });
    }
    return points;
  }

  const [monthYear, monthNumber] = month.split('-').map(Number);
  const days = new Date(Date.UTC(monthYear, monthNumber, 0)).getUTCDate();
  for (let day = 1; day <= days; day++) {
    const period = `${month}-${String(day).padStart(2, '0')}`;
    if (!source || period < source.referenceDate || period > source.endDate) {
      points.push({ period, income: null, expenses: null });
      continue;
    }
    let income = 0;
    let expenses = 0;
    for (const entry of source.projection.entries) {
      if (entry.date !== period) continue;
      if (entry.kind === 'income_expected') income += entry.remaining;
      else expenses += entry.remaining;
    }
    points.push({ period, income: income / 100, expenses: expenses / 100 });
  }
  return points;
}
