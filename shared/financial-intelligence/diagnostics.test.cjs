const { test } = require("node:test");
const assert = require("node:assert/strict");
const { snapshotFromRpc, parseCentavos: money } = require(
  process.env.DOMUS_FINANCIAL_TEST_MODULE,
);
const { projectCashFlow } = require(process.env.DOMUS_CASHFLOW_TEST_MODULE);
const { monthlyCashDiagnostics, protectedFundsImpact } = require(
  process.env.DOMUS_DIAGNOSTICS_TEST_MODULE,
);
const { reserveProgress, parsePolicySnapshot } = require(
  process.env.DOMUS_POLICY_TEST_MODULE,
);
const snapshot = () =>
  snapshotFromRpc({
    version: 1,
    referenceDate: "2028-01-05",
    capturedAt: "2028-01-05T12:00:00Z",
    accounts: [
      {
        id: "1",
        name: "Conta",
        holder: "Pessoa",
        balance: "1000.00",
        confirmedAt: "2028-01-05T12:00:00Z",
      },
    ],
    incomes: [],
    incomeOverrides: [],
    expenses: [],
    cards: [],
    statements: [],
    movements: [
      {
        id: "1",
        accountId: "1",
        kind: "income",
        amount: "500.00",
        signedAmount: "500.00",
        date: "2028-01-03",
        month: "2028-01-01",
        incomeId: "i",
        expenseId: null,
        cardId: null,
        reversalOf: null,
      },
    ],
    legacyPaymentStatuses: [],
    investments: [],
  });
test("margem percentual e aporte aparecem como estimativa independente por mês", () => {
  const s = snapshot(),
    events = { status: "complete", items: s.events.items };
  const p = projectCashFlow({
    referenceDate: s.referenceDate,
    endDate: "2028-02-28",
    accounts: s.accounts,
    actualMovements: events,
    planned: {
      status: "complete",
      items: [
        {
          id: "1",
          kind: "expense_due",
          sourceId: "e",
          sourceMonth: "2028-01-01",
          date: "2028-01-10",
          amount: money("200.00"),
          accountId: "1",
        },
      ],
    },
    includeExpectedIncome: true,
  });
  const rows = monthlyCashDiagnostics(
    s,
    p,
    {
      marginKind: "percent",
      marginValue: "10.00",
      monthlyContribution: "100.00",
      essentialMonthlyExpenses: null,
      reserveTargetMonths: null,
      reserveInUse: false,
    },
    "2028-02-28",
  ).rows;
  assert.equal(rows[0].income, 50000);
  assert.equal(rows[0].expense, 20000);
  assert.equal(rows[0].margin, 5000);
  assert.equal(rows[0].afterPolicy, 15000);
  assert.equal(rows[1].margin, null);
  assert.equal(rows[1].afterPolicy, null);
});
test("meta da reserva usa custo essencial informado e não inventa cobertura para custo ausente", () => {
  const raw = {
    policy: {
      marginKind: null,
      marginValue: null,
      monthlyContribution: null,
      essentialMonthlyExpenses: "200.00",
      reserveTargetMonths: 6,
      reserveInUse: false,
    },
    goals: [],
    allocations: [
      {
        id: "1",
        accountId: "1",
        kind: "reserve",
        goalId: null,
        amount: "300.00",
      },
    ],
  };
  const result = reserveProgress(parsePolicySnapshot(raw));
  assert.equal(result.reserved, 30000);
  assert.equal(result.target, 120000);
  assert.equal(result.deficit, 90000);
  assert.equal(result.coverage, 1.5);
  raw.policy.essentialMonthlyExpenses = null;
  assert.equal(reserveProgress(parsePolicySnapshot(raw)).coverage, null);
});
test("reserva protegida e metas são subtraídas uma vez e usuário pode usar reserva", () => {
  const s = snapshot(),
    p = { minimumBalance: money("800.00") };
  const plan = {
    policy: {
      marginKind: null,
      marginValue: null,
      monthlyContribution: null,
      essentialMonthlyExpenses: null,
      reserveTargetMonths: null,
      reserveInUse: false,
    },
    goals: [],
    allocations: [
      {
        id: "1",
        accountId: "1",
        kind: "reserve",
        goalId: null,
        amount: "200.00",
      },
      { id: "2", accountId: "1", kind: "goal", goalId: "1", amount: "100.00" },
    ],
  };
  assert.equal(protectedFundsImpact(s, p, plan).minimumAfterProtected, 50000);
  plan.policy.reserveInUse = true;
  assert.equal(protectedFundsImpact(s, p, plan).minimumAfterProtected, 70000);
});
test("compra de dólares aparece na saída de caixa sem ser novamente descontada do saldo", () => {
  const s = snapshot();
  s.events.items.push({
    id: "fx:1",
    kind: "foreign_exchange",
    accountId: "1",
    date: "2028-01-04",
    signedAmount: money("-100.00"),
  });
  const p = projectCashFlow({
    referenceDate: s.referenceDate,
    endDate: "2028-01-31",
    accounts: s.accounts,
    actualMovements: { status: "complete", items: s.events.items },
    planned: { status: "complete", items: [] },
    includeExpectedIncome: true,
  });
  assert.equal(p.projectedBalance, 100000);
  const rows = monthlyCashDiagnostics(s, p, null, "2028-01-31").rows;
  assert.equal(rows[0].expense, 10000);
});
