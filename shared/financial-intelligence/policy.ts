import {
  parseCentavos,
  sumCentavos,
  type Centavos,
  type SnapshotAccount,
} from "./index";

export interface FinancialPolicy {
  marginKind: "amount" | "percent" | null;
  marginValue: string | null;
  monthlyContribution: string | null;
  essentialMonthlyExpenses: string | null;
  reserveTargetMonths: number | null;
  reserveInUse: boolean;
}
export interface FinancialGoal {
  id: string;
  name: string;
  targetAmount: string;
  targetDate: string | null;
  priority: "flexible" | "required";
  archived: boolean;
}
export interface FinancialAllocation {
  id: string;
  accountId: string;
  kind: "reserve" | "goal";
  goalId: string | null;
  amount: string;
}
export interface PolicySnapshot {
  policy: FinancialPolicy | null;
  goals: FinancialGoal[];
  allocations: FinancialAllocation[];
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Dados de planejamento inválidos.");
  return value as Record<string, unknown>;
}
function id(value: unknown): string {
  if (typeof value !== "string" || !/^\d+$/.test(value))
    throw new Error("Identificador inválido.");
  return value;
}
function amount(value: unknown, nullable = false): string | null {
  if (value === null && nullable) return null;
  if (
    typeof value !== "string" ||
    parseCentavos(value) === null ||
    value.startsWith("-")
  )
    throw new Error("Valor inválido.");
  return value;
}
export function parsePolicySnapshot(value: unknown): PolicySnapshot {
  const raw = object(value);
  if (!Array.isArray(raw.goals) || !Array.isArray(raw.allocations))
    throw new Error("Dados de planejamento incompletos.");
  let policy: FinancialPolicy | null = null;
  if (raw.policy !== null) {
    const p = object(raw.policy);
    if (
      (p.marginKind !== null &&
        p.marginKind !== "amount" &&
        p.marginKind !== "percent") ||
      typeof p.reserveInUse !== "boolean" ||
      (p.reserveTargetMonths !== null &&
        (!Number.isInteger(p.reserveTargetMonths) ||
          Number(p.reserveTargetMonths) < 1 ||
          Number(p.reserveTargetMonths) > 120))
    )
      throw new Error("Preferências inválidas.");
    const margin = amount(p.marginValue, true);
    if ((p.marginKind === null) !== (margin === null))
      throw new Error("Margem inválida.");
    policy = {
      marginKind: p.marginKind as FinancialPolicy["marginKind"],
      marginValue: margin,
      monthlyContribution: amount(p.monthlyContribution, true),
      essentialMonthlyExpenses: amount(p.essentialMonthlyExpenses, true),
      reserveTargetMonths: p.reserveTargetMonths as number | null,
      reserveInUse: p.reserveInUse,
    };
  }
  const goals = raw.goals.map((value) => {
    const g = object(value);
    if (
      typeof g.name !== "string" ||
      !g.name ||
      typeof g.archived !== "boolean" ||
      (g.priority !== "required" && g.priority !== "flexible") ||
      (g.targetDate !== null && typeof g.targetDate !== "string")
    )
      throw new Error("Meta inválida.");
    return {
      id: id(g.id),
      name: g.name,
      targetAmount: amount(g.targetAmount)!,
      targetDate: g.targetDate as string | null,
      priority: g.priority as FinancialGoal["priority"],
      archived: g.archived,
    };
  });
  const goalIds = new Set(goals.map((g) => g.id));
  const allocations = raw.allocations.map((value) => {
    const a = object(value);
    if (
      (a.kind !== "reserve" && a.kind !== "goal") ||
      (a.kind === "reserve" && a.goalId !== null) ||
      (a.kind === "goal" &&
        (typeof a.goalId !== "string" || !goalIds.has(a.goalId)))
    )
      throw new Error("Valor separado inválido.");
    return {
      id: id(a.id),
      accountId: id(a.accountId),
      kind: a.kind as FinancialAllocation["kind"],
      goalId: a.goalId as string | null,
      amount: amount(a.amount)!,
    };
  });
  return { policy, goals, allocations };
}
export function summarizeAllocations(
  accounts: readonly SnapshotAccount[],
  data: PolicySnapshot,
) {
  const warnings: string[] = [];
  const rows = accounts.map((account) => {
    const allocations = data.allocations.filter(
      (a) => a.accountId === account.id,
    );
    const total = sumCentavos(allocations.map((a) => parseCentavos(a.amount)!));
    if (total === null)
      throw new Error("Valor separado fora do limite seguro.");
    const reserve = sumCentavos(
      allocations
        .filter((a) => a.kind === "reserve")
        .map((a) => parseCentavos(a.amount)!),
    );
    if (reserve === null) throw new Error("Reserva fora do limite seguro.");
    const raw = account.balance - total;
    if (!Number.isSafeInteger(raw))
      throw new Error("Saldo fora do limite seguro.");
    if (raw < 0)
      warnings.push(
        `Os valores separados de ${account.name} excedem o saldo registrado.`,
      );
    const protectedAmount = data.policy?.reserveInUse ? total - reserve : total;
    return {
      accountId: account.id,
      name: account.name,
      holder: account.holder,
      balance: account.balance,
      reserve,
      allocated: total,
      free: raw as Centavos,
      available: (account.balance - protectedAmount) as Centavos,
    };
  });
  if (data.allocations.some((x) => !accounts.some((a) => a.id === x.accountId)))
    warnings.push("Há valores separados em contas indisponíveis.");
  return { rows, warnings };
}

/** Manual essential-cost estimate; null means there is not enough information. */
export function reserveProgress(data: PolicySnapshot) {
  const reserved = sumCentavos(
    data.allocations
      .filter((a) => a.kind === "reserve")
      .map((a) => parseCentavos(a.amount)!),
  );
  const essential =
    data.policy?.essentialMonthlyExpenses == null
      ? null
      : parseCentavos(data.policy.essentialMonthlyExpenses);
  const months = data.policy?.reserveTargetMonths ?? null;
  if (reserved === null) return null;
  const target =
    essential !== null &&
    months !== null &&
    Number.isSafeInteger(essential * months)
      ? essential * months
      : null;
  return {
    reserved,
    target,
    deficit: target === null ? null : Math.max(0, target - reserved),
    coverage: essential !== null && essential > 0 ? reserved / essential : null,
  };
}
