import {
  type CapturedFinancialSnapshotV1,
  type Centavos,
  type DataSet,
} from "./index";
import { projectCashFlow, type PlannedCashItem } from "./cashflow";
import { plannedFromSnapshot } from "./planned";

export interface PurchaseSimulation {
  date: string;
  amount: Centavos;
  entry: Centavos;
  method: "cash" | "card";
  installments: number;
  accountId: string;
  cardId?: string;
  availableLimit?: Centavos | null;
}
function parts(value: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(value))
    throw new Error("Data inválida.");
  const y = Number(value.slice(0, 4)),
    m = Number(value.slice(5, 7)),
    d = Number(value.slice(8));
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    y < 1900 ||
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  )
    throw new Error("Data inválida.");
  return { month: y * 12 + m - 1, day: d };
}
function monthDate(index: number, day: number): string {
  const y = Math.floor(index / 12),
    m = (index % 12) + 1,
    max = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(Math.min(day, max)).padStart(2, "0")}`;
}
function cents(value: number): Centavos {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error("Valor inválido ou fora do limite seguro.");
  return value as Centavos;
}

/** Simulates only explicit prices; does not create a purchase or infer credit limits. */
export function simulatePurchase(
  snapshot: CapturedFinancialSnapshotV1,
  input: PurchaseSimulation,
) {
  const purchase = parts(input.date),
    today = parts(snapshot.referenceDate);
  if (input.date < snapshot.referenceDate || purchase.month - today.month > 120)
    throw new Error("Informe uma data futura dentro de 120 meses.");
  if (
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0 ||
    !Number.isSafeInteger(input.entry) ||
    input.entry < 0 ||
    input.entry >= input.amount
  )
    throw new Error("Informe um valor total e uma entrada válidos.");
  if (
    !snapshot.accounts ||
    snapshot.accounts.status === "unavailable" ||
    !snapshot.accounts.items.some((a) => a.id === input.accountId)
  )
    throw new Error("Escolha uma conta cadastrada.");
  if (input.method !== "cash" && input.method !== "card")
    throw new Error("Tipo de compra inválido.");
  if (
    !Number.isInteger(input.installments) ||
    input.installments < 1 ||
    input.installments > 120 ||
    (input.method === "cash" && (input.installments !== 1 || input.entry !== 0))
  )
    throw new Error("Quantidade ou entrada inválida.");
  if (
    input.availableLimit != null &&
    (!Number.isSafeInteger(input.availableLimit) || input.availableLimit < 0)
  )
    throw new Error("Limite do cartão inválido.");
  const financed = input.amount - input.entry;
  if (input.method === "card" && input.installments > financed)
    throw new Error("Cada parcela deve ter pelo menos um centavo.");
  const partsList: { value: Centavos; due: string; closingMonth: string }[] =
    [];
  if (input.method === "card") {
    const card = snapshot.sources.cards.find(
      (value) => value.id === input.cardId,
    );
    if (
      !card ||
      typeof card.closingDay !== "number" ||
      typeof card.dueDay !== "number" ||
      !Number.isInteger(card.closingDay) ||
      !Number.isInteger(card.dueDay) ||
      card.closingDay < 1 ||
      card.closingDay > 31 ||
      card.dueDay < 1 ||
      card.dueDay > 31
    )
      throw new Error(
        "O cartão precisa ter fechamento e vencimento definidos.",
      );
    for (let i = 0; i < input.installments; i++) {
      const chargeMonth = purchase.month + i,
        chargeDate = monthDate(chargeMonth, purchase.day),
        closing = monthDate(chargeMonth, card.closingDay);
      const statementMonth = chargeMonth + (chargeDate >= closing ? 1 : 0);
      const statementClosing = monthDate(statementMonth, card.closingDay);
      let due = monthDate(statementMonth, card.dueDay);
      if (due <= statementClosing)
        due = monthDate(statementMonth + 1, card.dueDay);
      partsList.push({
        value: cents(
          Math.floor(financed / input.installments) +
            (i < financed % input.installments ? 1 : 0),
        ),
        due,
        closingMonth: monthDate(statementMonth, 1),
      });
    }
  }
  const obligationEnd = partsList.length
    ? partsList[partsList.length - 1].due
    : input.date;
  // Always compare at least 12 calendar months and extend through the last instalment.
  const standardEnd = monthDate(today.month + 11, 31);
  const endDate = obligationEnd > standardEnd ? obligationEnd : standardEnd;
  // The planning horizon counts months from the snapshot and must cover the full obligation.
  if (parts(endDate).month - today.month > 120)
    throw new Error(
      "A última parcela ultrapassa o horizonte máximo de 120 meses.",
    );
  const planned = plannedFromSnapshot(snapshot, endDate);
  if (planned.status === "unavailable")
    throw new Error("Previsões indisponíveis.");
  const altered: PlannedCashItem[] = planned.items.map((item) => ({ ...item }));
  if (input.method === "cash" || input.entry > 0)
    altered.push({
      id: "simulation:entry",
      kind: "expense_due",
      sourceId: "simulation:entry",
      sourceMonth: monthDate(purchase.month, 1),
      date: input.date,
      accountId: input.accountId,
      amount: input.method === "cash" ? input.amount : input.entry,
    });
  for (const part of partsList) {
    const found = altered.find(
      (item) =>
        item.kind === "statement_due" &&
        item.sourceId === input.cardId &&
        item.sourceMonth === part.closingMonth,
    );
    if (found) {
      found.amount = cents(found.amount + part.value);
      if (found.accountId !== input.accountId) found.accountId = null;
    } else
      altered.push({
        id: `simulation:${input.cardId}:${part.closingMonth}`,
        kind: "statement_due",
        sourceId: input.cardId!,
        sourceMonth: part.closingMonth,
        date: part.due,
        accountId: input.accountId,
        amount: part.value,
      });
  }
  const movements: DataSet<import("./index").FinancialEvent> =
    snapshot.events.status === "partial" &&
    snapshot.events.reason ===
      "Movimentações reais carregadas; eventos previstos ainda não foram gerados."
      ? { status: "complete", items: snapshot.events.items }
      : snapshot.events;
  const common = {
    referenceDate: snapshot.referenceDate,
    endDate,
    accounts: snapshot.accounts,
    actualMovements: movements,
    includeExpectedIncome: true,
  };
  const baseline = projectCashFlow({ ...common, planned });
  const scenario = projectCashFlow({
    ...common,
    planned: { ...planned, items: altered },
  });
  if (!baseline || !scenario)
    throw new Error("Dados insuficientes para projetar caixa.");
  const limitInsufficient =
    input.method === "card" && input.availableLimit != null
      ? financed > input.availableLimit
      : null;
  return {
    total: input.amount,
    entry: input.entry,
    installments: partsList,
    baseline,
    scenario,
    endDate,
    limitInsufficient,
    warnings: [
      ...scenario.warnings,
      ...(input.method === "card" && input.availableLimit == null
        ? [
            "O limite disponível do cartão não foi informado e precisa ser conferido.",
          ]
        : []),
      "Os cálculos são parciais e não aprovam a compra automaticamente.",
    ],
  };
}
