/** Monetary values in the contract are safe integers in centavos, never floats. */
export type Centavos = number & { readonly __centavos: unique symbol };

export function parseCentavos(value: string): Centavos | null {
  const match = /^(-?)(\d{1,12})(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;
  const cents = (Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"))) * (match[1] ? -1 : 1);
  return Number.isSafeInteger(cents) ? cents as Centavos : null;
}

export function sumCentavos(values: readonly Centavos[]): Centavos | null {
  let total = 0;
  for (const value of values) {
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(total + value)) return null;
    total += value;
  }
  return total as Centavos;
}

/** Missing or incomplete data must not be mistaken for an empty list. */
export type DataSet<T> =
  | { status: "complete"; items: readonly T[] }
  | { status: "partial"; items: readonly T[]; reason: string }
  | { status: "unavailable"; reason: string };

export interface SnapshotAccount {
  id: string;
  name: string;
  holder: string;
  balance: Centavos;
  confirmedAt: string;
}

export interface AccountBalanceRow {
  account_id: number;
  name: string;
  holder_name: string;
  balance: string;
  confirmed_at: string;
}

/** Convert only a successfully loaded, complete account response. */
export function accountsFromBalances(rows: readonly AccountBalanceRow[]): DataSet<SnapshotAccount> {
  const items: SnapshotAccount[] = [];
  const ids = new Set<number>();
  for (const row of rows) {
    const balance = parseCentavos(row.balance);
    if (!Number.isSafeInteger(row.account_id) || row.account_id <= 0 || ids.has(row.account_id) || balance === null) {
      return { status: "unavailable", reason: "Os saldos recebidos são inválidos ou contêm contas duplicadas." };
    }
    ids.add(row.account_id);
    items.push({ id: String(row.account_id), name: row.name, holder: row.holder_name, balance, confirmedAt: row.confirmed_at });
  }
  return { status: "complete", items };
}

/** Actual settlements and planned obligations are separate; a credit purchase is not a cash payment. */
export type FinancialEvent =
  | { id: string; kind: "income_received" | "expense_paid" | "statement_paid"; accountId: string; amount: Centavos; date: string; sourceId: string; sourceMonth: string }
  | { id: string; kind: "foreign_exchange"; accountId: string; signedAmount: Centavos; date: string }
  | { id: string; kind: "reversal"; accountId: string; signedAmount: Centavos; date: string; reversalOf: string }
  | { id: string; kind: "income_expected" | "expense_due" | "statement_due"; accountId: string | null; amount: Centavos; date: string | null; sourceId: string; sourceMonth: string }
  | { id: string; kind: "credit_purchase"; cardId: string; amount: Centavos; date: string | null; sourceId: string };

export interface FinancialSnapshotV1 {
  version: 1;
  currency: "BRL";
  timeZone: "America/Sao_Paulo";
  referenceDate: string;
  capturedAt: string;
  accounts: DataSet<SnapshotAccount>;
  events: DataSet<FinancialEvent>;
}

export function snapshotFromAccounts(input: {
  referenceDate: string;
  capturedAt: string;
  accounts: DataSet<SnapshotAccount>;
}): FinancialSnapshotV1 {
  return {
    version: 1,
    currency: "BRL",
    timeZone: "America/Sao_Paulo",
    ...input,
    events: { status: "unavailable", reason: "Eventos financeiros ainda não foram carregados integralmente." },
  };
}

/** Records are retained without inventing future occurrences or interpreting legacy statuses. */
export type SourceRecord = Readonly<Record<string, string | number | boolean | null>>;
export interface SnapshotSources {
  incomes: readonly SourceRecord[];
  incomeOverrides: readonly SourceRecord[];
  expenses: readonly SourceRecord[];
  cards: readonly SourceRecord[];
  statements: readonly SourceRecord[];
  movements: readonly SourceRecord[];
  legacyPaymentStatuses: readonly SourceRecord[];
  investments: readonly SourceRecord[];
}
export interface CapturedFinancialSnapshotV1 extends FinancialSnapshotV1 {
  sources: SnapshotSources;
}

const sourceNames = ["incomes", "incomeOverrides", "expenses", "cards", "statements", "movements", "legacyPaymentStatuses", "investments"] as const;
const sourceAmounts: Record<typeof sourceNames[number], readonly string[]> = {
  incomes: ["value"], incomeOverrides: ["value"], expenses: ["value", "installmentTotal"],
  cards: [], statements: ["bankTotal", "calculatedTotal"], movements: ["amount", "signedAmount"],
  legacyPaymentStatuses: [], investments: ["value"],
};
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Retrato financeiro inválido.");
  return value as Record<string, unknown>;
}
function requiredText(value: unknown): string {
  if (typeof value !== "string" || !value) throw new Error("Retrato financeiro incompleto.");
  return value;
}
function moneyField(value: unknown): Centavos {
  const parsed = typeof value === "string" ? parseCentavos(value) : null;
  if (parsed === null) throw new Error("Valor financeiro inválido ou fora do limite seguro.");
  return parsed;
}
function sourceRecords(raw: unknown, name: typeof sourceNames[number]): SourceRecord[] {
  if (!Array.isArray(raw)) throw new Error(`Dados de ${name} indisponíveis.`);
  return raw.map(value => {
    const item = record(value);
    for (const field of sourceAmounts[name]) {
      if (item[field] === null && (field === "installmentTotal" || field === "bankTotal")) continue;
      moneyField(item[field]);
    }
    for (const value of Object.values(item)) {
      if (value !== null && !["string", "number", "boolean"].includes(typeof value)) throw new Error(`Dados de ${name} inválidos.`);
    }
    return item as SourceRecord;
  });
}

/** Parse a single, atomic RPC response. Monetary source fields remain decimal strings. */
export function snapshotFromRpc(value: unknown): CapturedFinancialSnapshotV1 {
  const raw = record(value);
  if (raw.version !== 1 || !Array.isArray(raw.accounts)) throw new Error("Versão ou contas do retrato inválidas.");
  const accountIds = new Set<string>();
  const accounts = raw.accounts.map(value => {
    const item = record(value);
    const id = requiredText(item.id);
    if (accountIds.has(id)) throw new Error("Conta duplicada no retrato.");
    accountIds.add(id);
    return { id, name: requiredText(item.name), holder: requiredText(item.holder), balance: moneyField(item.balance), confirmedAt: requiredText(item.confirmedAt) };
  });
  const sources = Object.fromEntries(sourceNames.map(name => [name, sourceRecords(raw[name], name)])) as unknown as SnapshotSources;
  const movementIds = new Set<string>();
  const events: FinancialEvent[] = sources.movements.map(item => {
    const id = requiredText(item.id);
    if (movementIds.has(id)) throw new Error("Movimentação duplicada no retrato.");
    movementIds.add(id);
    const accountId = requiredText(item.accountId);
    if (!accountIds.has(accountId)) throw new Error("Conta da movimentação não encontrada.");
    const date = requiredText(item.date);
    if (item.kind === "foreign_exchange") return { id, kind: "foreign_exchange", accountId, date, signedAmount: moneyField(item.signedAmount) };
    if (item.kind === "reversal") return { id, kind: "reversal", accountId, date, signedAmount: moneyField(item.signedAmount), reversalOf: requiredText(item.reversalOf) };
    const kind = item.kind === "income" ? "income_received" : item.kind === "expense" ? "expense_paid" : item.kind === "statement" ? "statement_paid" : null;
    if (!kind) throw new Error("Tipo de movimentação desconhecido.");
    return { id, kind, accountId, date, amount: moneyField(item.amount), sourceId: requiredText(item.kind === "income" ? item.incomeId : item.kind === "expense" ? item.expenseId : item.cardId), sourceMonth: requiredText(item.month) };
  });
  return {
    version: 1, currency: "BRL", timeZone: "America/Sao_Paulo",
    referenceDate: requiredText(raw.referenceDate), capturedAt: requiredText(raw.capturedAt),
    accounts: { status: "complete", items: accounts },
    events: { status: "partial", items: events, reason: "Movimentações reais carregadas; eventos previstos ainda não foram gerados." },
    sources,
  };
}

/** The client must use its authenticated Supabase session; errors are never converted to an empty snapshot. */
export async function loadFinancialSnapshot(rpc: () => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<CapturedFinancialSnapshotV1> {
  const { data, error } = await rpc();
  if (error) throw new Error(error.message);
  return snapshotFromRpc(data);
}
