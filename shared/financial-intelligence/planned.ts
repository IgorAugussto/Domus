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
  if (snapshot.sources.investments.length) warnings.add('Aportes e resgates de investimentos não estão incluídos nesta estimativa.');
  if (snapshot.sources.legacyPaymentStatuses.some(row => row.paid === true)) warnings.add('Marcações antigas de pagamento não confirmam data nem conta e precisam de conferência.');
  const overrides = new Map<string, Centavos>();
  for (const row of snapshot.sources.incomeOverrides) {
    const id = text(row, 'incomeId'), month = text(row, 'month');
    monthIndex(month);
    const value = typeof row.value === 'string' ? parseCentavos(row.value) : null;
    if (value === null || value < 0) throw new Error('Valor previsto inválido.');
    overrides.set(`${id}:${month}`, value);
  }
  for (const row of snapshot.sources.incomes) {
    try {
      const id = text(row, 'id'), start = dateParts(text(row, 'startDate'));
      const end = row.endDate === null ? null : dateParts(text(row, 'endDate')).index;
      const recurring = row.recurring === true;
      if (row.recurring !== true && row.recurring !== false) throw new Error('Recorrência de receita desconhecida.');
      if (recurring && row.frequency !== 'Monthly') throw new Error('Frequência de receita não suportada.');
      const standard = amount(row.value);
      let hasForecast = false;
      for (let month = first; month <= last; month++) {
        if (month < start.index || (end !== null && month > end) || (!recurring && month !== start.index)) continue;
        const sourceMonth = monthAt(month);
        const expected = overrides.get(`${id}:${sourceMonth}`) ?? standard;
        if (expected === 0) continue;
        hasForecast = true;
        items.push({ id:`income:${id}:${sourceMonth}`,kind:'income_expected',sourceId:id,sourceMonth,
          date:monthDate(month,start.day),accountId:null,amount:expected });
      }
      if (hasForecast) warnings.add('A data da receita usa o dia cadastrado como estimativa; a conta de recebimento não está definida.');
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
  const cards = new Map(snapshot.sources.cards.map(card => [String(card.id), card]));
  const statementTotals = new Map<string, { cardId: string; month: number; value: number }>();
  const localPurchaseDate = (value: string): string => {
    const time = new Date(value);
    if (!Number.isFinite(time.getTime())) throw new Error('Data de compra inválida.');
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(time);
    const part = (kind: string) => parts.find(item => item.type === kind)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  };
  for (const row of snapshot.sources.expenses) {
    if (row.paymentType !== 'Cartão de Crédito') continue;
    try {
      const cardId = text(row,'cardId'), card = cards.get(cardId);
      if (!card || typeof card.closingDay !== 'number' || !Number.isInteger(card.closingDay) || card.closingDay < 1 || card.closingDay > 31) throw new Error('Fechamento desconhecido.');
      const start = dateParts(text(row,'startDate'));
      const purchase = dateParts(typeof row.purchaseAt === 'string' ? localPurchaseDate(row.purchaseAt) : text(row,'startDate'));
      const duration = row.durationInMonths;
      if (typeof duration !== 'number' || !Number.isSafeInteger(duration) || duration < 1) throw new Error('Duração inválida.');
      if (!['Monthly','One-time','Annually','Yearly'].includes(text(row,'frequency'))) throw new Error('Frequência desconhecida.');
      const standard = amount(row.value), total = row.installmentTotal === null ? null : amount(row.installmentTotal);
      for (let month = first - 2; month <= last; month++) {
        const occurrence = month - purchase.index, installment = month - start.index;
        if (occurrence < 0 || occurrence >= duration) continue;
        if ((row.frequency === 'Annually' || row.frequency === 'Yearly') && occurrence % 12 !== 0) continue;
        if (row.frequency === 'One-time' && occurrence !== 0) continue;
        if (installment < 0 || installment >= duration) { warnings.add('Há compras de cartão com datas inconsistentes que precisam de revisão.'); continue; }
        const chargeDate = monthDate(month,purchase.day), closingDate = monthDate(month,card.closingDay);
        if (typeof card.dueDay !== 'number' || !Number.isInteger(card.dueDay) || card.dueDay < 1 || card.dueDay > 31) throw new Error('Vencimento desconhecido.');
        const endMonth = month + (chargeDate >= closingDate ? 1 : 0);
        const closingMonth = endMonth + (monthDate(endMonth,card.dueDay) <= monthDate(endMonth,card.closingDay) ? 1 : 0);
        const value = total === null ? standard : Math.floor(total / duration) + (installment < total % duration ? 1 : 0);
        const id = `${cardId}:${monthAt(closingMonth)}`, previous = statementTotals.get(id)?.value ?? 0;
        if (!Number.isSafeInteger(previous + value)) throw new Error('Fatura fora do limite seguro.');
        statementTotals.set(id,{cardId,month:closingMonth,value:previous + value});
      }
    } catch { warnings.add('Há compras de cartão com dados ou fechamento incompletos, não incluídas na previsão.'); }
  }
  for (const statement of snapshot.sources.statements) {
    try {
      const cardId = text(statement,'cardId'), month = monthIndex(text(statement,'month'));
      if (month < first - 1 || month > last || statement.bankTotal === null) continue;
      const bankTotal = typeof statement.bankTotal === 'string' ? parseCentavos(statement.bankTotal) : null;
      if (bankTotal === null || bankTotal < 0 || !cards.has(cardId)) throw new Error('Fatura inválida.');
      const id = `${cardId}:${monthAt(month)}`, calculated = statementTotals.get(id)?.value ?? 0;
      if (bankTotal !== calculated) warnings.add('Há diferença entre valor informado pelo banco e compras registradas; foi usado o valor do banco.');
      statementTotals.set(id,{cardId,month,value:bankTotal});
    } catch { warnings.add('Há faturas com dados incompletos que precisam de conferência.'); }
  }
  for (const { cardId, month, value } of statementTotals.values()) {
    if (value <= 0) continue;
    const card = cards.get(cardId);
    if (!card || typeof card.closingDay !== 'number' || typeof card.dueDay !== 'number' || !Number.isInteger(card.dueDay) || card.dueDay < 1 || card.dueDay > 31) {
      warnings.add('Há faturas sem vencimento configurado, não incluídas na previsão.'); continue;
    }
    const dueDate = monthDate(month,card.dueDay);
    const sourceMonth = monthAt(month);
    items.push({ id:`statement:${cardId}:${sourceMonth}`,kind:'statement_due',sourceId:cardId,sourceMonth,
      date:dueDate,accountId:null,amount:value as Centavos });
    warnings.add('O vencimento da fatura é estimado pelo dia cadastrado; a conta de pagamento não está definida.');
  }
  return { status:'partial', items, reason:[...warnings].join(' ') };
}
