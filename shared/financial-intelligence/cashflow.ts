import { type Centavos, type DataSet, type FinancialEvent, type SnapshotAccount, sumCentavos } from './index';

export interface PlannedCashItem {
  id: string;
  kind: 'income_expected' | 'expense_due' | 'statement_due';
  sourceId: string;
  sourceMonth: string;
  date: string | null;
  accountId: string | null;
  amount: Centavos;
}
export interface CashProjectionEntry {
  id: string;
  kind: PlannedCashItem['kind'];
  sourceId: string;
  sourceMonth: string;
  date: string;
  accountId: string | null;
  remaining: Centavos;
  householdBalance: Centavos;
}
export interface CashProjection {
  status: 'complete' | 'partial';
  initialBalance: Centavos;
  projectedBalance: Centavos;
  minimumBalance: Centavos;
  minimumDate: string;
  byAccount: readonly { accountId: string; initialBalance: Centavos; projectedBalance: Centavos }[];
  entries: readonly CashProjectionEntry[];
  warnings: readonly string[];
}

function safeSum(values: readonly Centavos[]): Centavos {
  const total = sumCentavos(values);
  if (total === null) throw new Error('Valor fora do limite seguro de cálculo.');
  return total;
}
function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7)), day = Number(date.slice(8));
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}
function key(kind: string, id: string, month: string): string {
  return `${kind}:${id}:${month.slice(0, 7)}`;
}
function addWarning(warnings: Set<string>, message: string) { warnings.add(message); }

/** Pure scenario calculation. Actual movements are already part of the current balances. */
export function projectCashFlow(input: {
  referenceDate: string;
  endDate: string;
  accounts: DataSet<SnapshotAccount>;
  planned: DataSet<PlannedCashItem>;
  actualMovements: DataSet<FinancialEvent>;
  includeExpectedIncome: boolean;
  stress?: { incomeReductionPercent: number; expenseIncreasePercent: number };
}): CashProjection | null {
  if (!validDate(input.referenceDate) || !validDate(input.endDate) || input.endDate < input.referenceDate) throw new Error('Período de projeção inválido.');
  if (input.stress && (![input.stress.incomeReductionPercent, input.stress.expenseIncreasePercent].every(value => Number.isInteger(value) && value >= 0 && value <= 100))) throw new Error('Percentual de estresse inválido.');
  if (input.accounts.status === 'unavailable' || input.accounts.items.length === 0 || input.planned.status === 'unavailable' || input.actualMovements.status === 'unavailable') return null;
  const warnings = new Set<string>();
  if (input.accounts.status === 'partial') addWarning(warnings, input.accounts.reason);
  if (input.planned.status === 'partial') addWarning(warnings, input.planned.reason);
  if (input.actualMovements.status === 'partial') addWarning(warnings, input.actualMovements.reason);
  const accounts = new Map<string, Centavos>();
  for (const account of input.accounts.items) {
    if (!account.id || accounts.has(account.id) || !Number.isSafeInteger(account.balance)) throw new Error('Conta ou saldo inválido.');
    accounts.set(account.id, account.balance);
  }
  const initialBalance = safeSum([...accounts.values()]);
  const originalBalances = new Map(accounts);
  const settlements = new Map<string, { group: string; signed: Centavos; kind: string; accountId: string }>();
  for (const event of input.actualMovements.items) {
    if (event.kind !== 'income_received' && event.kind !== 'expense_paid' && event.kind !== 'statement_paid') continue;
    if (!event.id || !event.sourceId || !validDate(event.sourceMonth) || !event.sourceMonth.endsWith('-01') || !validDate(event.date) || event.date > input.referenceDate || !accounts.has(event.accountId) || settlements.has(event.id) || !Number.isSafeInteger(event.amount) || event.amount <= 0) throw new Error('Movimentação inválida ou duplicada.');
    const kind = event.kind === 'income_received' ? 'income_expected' : event.kind === 'expense_paid' ? 'expense_due' : 'statement_due';
    settlements.set(event.id, { group: key(kind, event.sourceId, event.sourceMonth), signed: event.amount, kind: event.kind, accountId: event.accountId });
  }
  const settled = new Map<string, Centavos>();
  for (const item of settlements.values()) settled.set(item.group, safeSum([settled.get(item.group) ?? 0 as Centavos, item.signed]));
  const reversed = new Set<string>();
  for (const event of input.actualMovements.items) {
    if (event.kind !== 'reversal') continue;
    const original = settlements.get(event.reversalOf);
    if (!original || reversed.has(event.reversalOf) || event.accountId !== original.accountId || !validDate(event.date) || event.date > input.referenceDate || event.signedAmount !== (original.kind === 'income_received' ? -original.signed : original.signed)) throw new Error('Estorno sem movimentação original válida.');
    reversed.add(event.reversalOf);
    settled.set(original.group, safeSum([settled.get(original.group) ?? 0 as Centavos, -original.signed as Centavos]));
  }
  const pending: { item: PlannedCashItem; remaining: Centavos }[] = [];
  const plannedKeys = new Set<string>(), plannedIds = new Set<string>();
  for (const item of input.planned.items) {
    if (!item.id || !item.sourceId || !validDate(item.sourceMonth) || !item.sourceMonth.endsWith('-01') || !Number.isSafeInteger(item.amount) || item.amount <= 0 || (item.date !== null && !validDate(item.date))) throw new Error('Previsão inválida.');
    const group = key(item.kind, item.sourceId, item.sourceMonth);
    if (plannedIds.has(item.id) || plannedKeys.has(group)) throw new Error('Previsão duplicada.');
    plannedIds.add(item.id); plannedKeys.add(group);
    if (!input.includeExpectedIncome && item.kind === 'income_expected') continue;
    const alreadySettled = settled.get(group) ?? 0;
    if (alreadySettled > item.amount) addWarning(warnings, 'Há recebimentos ou pagamentos acima do valor previsto.');
    let remaining = Math.max(0, item.amount - alreadySettled) as Centavos;
    if (!remaining) continue;
    if (input.stress) {
      const percent = item.kind === 'income_expected' ? 100 - input.stress.incomeReductionPercent : 100 + input.stress.expenseIncreasePercent;
      const scaled = Math.floor(remaining / 100) * percent + Math.round((remaining % 100) * percent / 100);
      if (!Number.isSafeInteger(scaled)) throw new Error('Valor fora do limite seguro de cálculo.');
      remaining = scaled as Centavos;
      if (!remaining) continue;
    }
    if (!item.date) { addWarning(warnings, 'Há valores pendentes sem data prevista, não incluídos no saldo projetado.'); continue; }
    if (item.date < input.referenceDate) { addWarning(warnings, 'Há valores pendentes vencidos ou atrasados, não incluídos no saldo projetado.'); continue; }
    if (item.date > input.endDate) continue;
    if (item.accountId === null) addWarning(warnings, 'Há valores sem conta definida: o total considera esses valores, mas os saldos por conta são parciais.');
    else if (!accounts.has(item.accountId)) { addWarning(warnings, 'Há valores vinculados a uma conta não encontrada, não incluídos no saldo projetado.'); continue; }
    pending.push({ item, remaining });
  }
  // Outflows first for same-day events: a conservative ordering, not a claim about actual timing.
  pending.sort((a, b) => a.item.date!.localeCompare(b.item.date!) || Number(a.item.kind === 'income_expected') - Number(b.item.kind === 'income_expected') || a.item.id.localeCompare(b.item.id));
  let householdBalance = initialBalance, minimumBalance = initialBalance, minimumDate = input.referenceDate;
  const entries: CashProjectionEntry[] = [];
  for (const { item, remaining } of pending) {
    const change = (item.kind === 'income_expected' ? remaining : -remaining) as Centavos;
    householdBalance = safeSum([householdBalance, change]);
    if (item.accountId !== null) accounts.set(item.accountId, safeSum([accounts.get(item.accountId)!, change]));
    if (householdBalance < minimumBalance) { minimumBalance = householdBalance; minimumDate = item.date!; }
    entries.push({ id: item.id, kind: item.kind, sourceId: item.sourceId, sourceMonth: item.sourceMonth, date: item.date!, accountId: item.accountId, remaining, householdBalance });
  }
  return { status: warnings.size ? 'partial' : 'complete', initialBalance, projectedBalance: householdBalance, minimumBalance, minimumDate,
    byAccount: [...accounts].map(([accountId, projectedBalance]) => ({ accountId, initialBalance: originalBalances.get(accountId)!, projectedBalance })),
    entries, warnings: [...warnings] };
}
