import { parseCentavos, type CapturedFinancialSnapshotV1, type Centavos, type DataSet, type SourceRecord } from './index';
import { type PlannedCashItem } from './cashflow';

function monthIndex(month: string): number {
  if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month)) throw new Error('Competência inválida.');
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
}
function monthAt(index: number): string {
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}-01`;
}
function monthDate(index: number, day: number): string {
  const year = Math.floor(index / 12), month = index % 12 + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}
function text(item: SourceRecord, field: string): string {
  if (typeof item[field] !== 'string' || !item[field]) throw new Error(`Campo ${field} indisponível.`);
  return item[field];
}
function amount(value: unknown): Centavos {
  const cents = typeof value === 'string' ? parseCentavos(value) : null;
  if (cents === null || cents <= 0) throw new Error('Valor previsto inválido.');
  return cents;
}
function dateParts(date: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(date)) throw new Error('Data prevista inválida.');
  const day = Number(date.slice(8));
  const index = monthIndex(`${date.slice(0, 7)}-01`);
  if (day < 1 || monthDate(index, day) !== date) throw new Error('Data prevista inválida.');
  return { index, day };
}

/** Generate only the occurrences whose existing model can describe without inventing data. */
export function plannedFromSnapshot(snapshot: CapturedFinancialSnapshotV1, endDate: string): DataSet<PlannedCashItem> {
  const first = dateParts(snapshot.referenceDate).index;
  const last = dateParts(endDate).index;
  if (last < first || last - first > 120) throw new Error('Período deve compreender até 121 meses.');
  const items: PlannedCashItem[] = [];
  const warnings = new Set<string>();
  // Data outside this range may contain earlier obligations, so do not describe this as a complete forecast.
  warnings.add('Pendências anteriores e horários do mesmo dia precisam de conferência.');
  if (snapshot.sources.legacyPaymentStatuses.some(row => row.paid === true)) warnings.add('Marcações antigas de pagamento não confirmam data nem conta e precisam de conferência.');
  if (snapshot.sources.expenses.some(row => row.paymentType === 'Cartão de Crédito') || snapshot.sources.statements.length) warnings.add('Faturas de cartão ainda não foram incluídas nesta previsão.');
  const overrides = new Map<string, Centavos>();
  for (const row of snapshot.sources.incomeOverrides) {
    const id = text(row, 'incomeId'), month = text(row, 'month');
    monthIndex(month);
    overrides.set(`${id}:${month}`, amount(row.value));
  }
  for (const row of snapshot.sources.incomes) {
    try {
      const id = text(row, 'id'), start = dateParts(text(row, 'startDate'));
      const end = row.endDate === null ? null : dateParts(text(row, 'endDate')).index;
      const recurring = row.recurring === true;
      if (row.recurring !== true && row.recurring !== false) throw new Error('Recorrência de receita desconhecida.');
      if (recurring && row.frequency !== 'Monthly') throw new Error('Frequência de receita não suportada.');
      const standard = amount(row.value);
      for (let month = first; month <= last; month++) {
        if (month < start.index || (end !== null && month > end) || (!recurring && month !== start.index)) continue;
        const sourceMonth = monthAt(month);
        items.push({ id:`income:${id}:${sourceMonth}`,kind:'income_expected',sourceId:id,sourceMonth,
          date:monthDate(month,start.day),accountId:null,amount:overrides.get(`${id}:${sourceMonth}`) ?? standard });
      }
      warnings.add('A data da receita usa o dia cadastrado como estimativa; a conta de recebimento não está definida.');
    } catch { warnings.add('Há receitas com dados incompletos ou frequência ainda não suportada.'); }
  }
  for (const row of snapshot.sources.expenses) {
    if (row.paymentType === 'Cartão de Crédito') continue;
    try {
      const id = text(row,'id'), start = dateParts(text(row,'startDate'));
      const duration = row.durationInMonths;
      if (typeof duration !== 'number' || !Number.isSafeInteger(duration) || duration <= 0) throw new Error('Duração inválida.');
      if (!['Monthly','One-time','Annually','Yearly'].includes(text(row,'frequency'))) throw new Error('Frequência não suportada.');
      if (row.legacyPaid === true) warnings.add('Há despesas marcadas como pagas no modelo anterior; confirme as movimentações.');
      const standard = amount(row.value), total = row.installmentTotal === null ? null : amount(row.installmentTotal);
      for (let month = first; month <= last; month++) {
        const offset = month - start.index;
        if (offset < 0 || offset >= duration) continue;
        if ((row.frequency === 'Annually' || row.frequency === 'Yearly') && offset % 12 !== 0) continue;
        if (row.frequency === 'One-time' && offset !== 0) continue;
        const value = total === null ? standard : (Math.floor(total / duration) + (offset < total % duration ? 1 : 0)) as Centavos;
        const sourceMonth = monthAt(month);
        items.push({ id:`expense:${id}:${sourceMonth}`,kind:'expense_due',sourceId:id,sourceMonth,
          date:monthDate(month,start.day),accountId:typeof row.plannedAccountId === 'string' ? row.plannedAccountId : null,amount:value });
      }
    } catch { warnings.add('Há despesas com dados incompletos ou frequência ainda não suportada.'); }
  }
  return { status:'partial', items, reason:[...warnings].join(' ') };
}
