import {
  type CapturedFinancialSnapshotV1,
  type Centavos,
  parseCentavos,
  sumCentavos,
} from "./index";
import { type CashProjection } from "./cashflow";
import {
  type FinancialPolicy,
  type PolicySnapshot,
  summarizeAllocations,
} from "./policy";

const add = (...items: number[]): Centavos => {
  const result = sumCentavos(items as Centavos[]);
  if (result === null) throw new Error("Valor fora do limite seguro.");
  return result;
};
function ratioAmount(income: Centavos, percent: string): Centavos {
  const basis = parseCentavos(percent);
  if (basis === null || basis < 0 || basis > 10000 || income < 0)
    throw new Error("Margem inválida.");
  const value =
    Math.floor(income / 10000) * basis +
    Math.round(((income % 10000) * basis) / 10000);
  if (!Number.isSafeInteger(value))
    throw new Error("Valor fora do limite seguro.");
  return value as Centavos;
}
/** Cash-based, not an accrual budget: actual and pending entries must be reported as an estimate. */
export function monthlyCashDiagnostics(
  snapshot: CapturedFinancialSnapshotV1,
  projection: CashProjection,
  policy: FinancialPolicy | null,
  endDate: string,
) {
  const start = snapshot.referenceDate.slice(0, 7),
    end = endDate.slice(0, 7);
  const values = new Map<string, { income: Centavos; expense: Centavos }>();
  const adjust = (month: string, income: number, expense: number) => {
    if (month < start || month > end) return;
    const row = values.get(month) ?? {
      income: 0 as Centavos,
      expense: 0 as Centavos,
    };
    row.income = add(row.income, income);
    row.expense = add(row.expense, expense);
    values.set(month, row);
  };
  const originals = new Map<string, { income: boolean; amount: Centavos }>();
  if (snapshot.events.status !== "unavailable")
    for (const event of snapshot.events.items) {
      if (
        event.kind === "income_received" ||
        event.kind === "expense_paid" ||
        event.kind === "statement_paid"
      ) {
        const income = event.kind === "income_received";
        originals.set(event.id, { income, amount: event.amount });
        adjust(
          event.date.slice(0, 7),
          income ? event.amount : 0,
          income ? 0 : event.amount,
        );
      } else if (event.kind === "foreign_exchange") {
        // Exchange is a transfer of cash, not consumption; the cash-flow view records the outflow.
        adjust(event.date.slice(0, 7), 0, -event.signedAmount);
      }
    }
  if (snapshot.events.status !== "unavailable")
    for (const event of snapshot.events.items) {
      if (event.kind === "reversal") {
        const original = originals.get(event.reversalOf);
        if (!original) throw new Error("Estorno sem original.");
        adjust(
          event.date.slice(0, 7),
          original.income ? -original.amount : 0,
          original.income ? 0 : -original.amount,
        );
      }
    }
  for (const event of projection.entries)
    adjust(
      event.date.slice(0, 7),
      event.kind === "income_expected" ? event.remaining : 0,
      event.kind === "income_expected" ? 0 : event.remaining,
    );
  let current = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1;
  const final = Number(end.slice(0, 4)) * 12 + Number(end.slice(5, 7)) - 1;
  if (
    !Number.isSafeInteger(current) ||
    !Number.isSafeInteger(final) ||
    final < current ||
    final - current > 120
  )
    throw new Error("Período inválido.");
  for (; current <= final; current++) {
    const key = `${Math.floor(current / 12)}-${String((current % 12) + 1).padStart(2, "0")}`;
    if (!values.has(key))
      values.set(key, { income: 0 as Centavos, expense: 0 as Centavos });
  }
  const rows = [...values]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, value]) => {
      const remainder = add(value.income, -value.expense);
      const margin =
        policy?.marginKind === "amount" && policy.marginValue !== null
          ? parseCentavos(policy.marginValue)
          : policy?.marginKind === "percent" &&
              policy.marginValue !== null &&
              value.income > 0
            ? ratioAmount(value.income, policy.marginValue)
            : null;
      const contribution =
        policy?.monthlyContribution === null ||
        policy?.monthlyContribution === undefined
          ? null
          : parseCentavos(policy.monthlyContribution);
      const afterPolicy =
        margin === null || contribution === null
          ? null
          : add(remainder, -margin, -contribution);
      return {
        month,
        income: value.income,
        expense: value.expense,
        remainder,
        margin,
        contribution,
        afterPolicy,
      };
    });
  return {
    rows,
    partial: true as const,
    reason:
      "Inclui apenas valores registrados ou previstos com data; não é um orçamento completo.",
  };
}
export function protectedFundsImpact(
  snapshot: CapturedFinancialSnapshotV1,
  projection: CashProjection,
  plan: PolicySnapshot,
) {
  if (snapshot.accounts.status === "unavailable") return null;
  const summary = summarizeAllocations(snapshot.accounts.items, plan);
  let protectedTotal = 0 as Centavos;
  for (const allocation of plan.allocations) {
    if (allocation.kind === "reserve" && plan.policy?.reserveInUse) continue;
    const value = parseCentavos(allocation.amount);
    if (value === null) throw new Error("Valor separado inválido.");
    protectedTotal = add(protectedTotal, value);
  }
  return {
    protectedTotal,
    minimumAfterProtected: add(projection.minimumBalance, -protectedTotal),
    warnings: summary.warnings,
  };
}
