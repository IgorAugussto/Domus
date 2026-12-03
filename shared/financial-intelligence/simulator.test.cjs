const { test } = require("node:test");
const assert = require("node:assert/strict");
const { snapshotFromRpc, parseCentavos: money } = require(
  process.env.DOMUS_FINANCIAL_TEST_MODULE,
);
const { simulatePurchase } = require(process.env.DOMUS_SIMULATOR_TEST_MODULE);
const sample = () =>
  snapshotFromRpc({
    version: 1,
    referenceDate: "2028-01-01",
    capturedAt: "2028-01-01T12:00:00Z",
    accounts: [
      {
        id: "a",
        name: "Conta",
        holder: "Pessoa",
        balance: "1000.00",
        confirmedAt: "2028-01-01T12:00:00Z",
      },
    ],
    incomes: [],
    incomeOverrides: [],
    expenses: [],
    cards: [{ id: "c", closingDay: 7, dueDay: 14 }],
    statements: [],
    movements: [],
    legacyPaymentStatuses: [],
    investments: [],
  });

test("simula compra à vista sem gravar ou alterar captura", () => {
  const snapshot = sample(),
    original = JSON.stringify(snapshot);
  const result = simulatePurchase(snapshot, {
    date: "2028-01-05",
    method: "cash",
    amount: money("100.00"),
    entry: money("0.00"),
    installments: 1,
    accountId: "a",
  });
  assert.equal(result.baseline.projectedBalance, 100000);
  assert.equal(result.scenario.projectedBalance, 90000);
  assert.equal(JSON.stringify(snapshot), original);
});

test("divide centavos e observa fechamento sem inventar limite", () => {
  const result = simulatePurchase(sample(), {
    date: "2028-01-07",
    method: "card",
    amount: money("100.00"),
    entry: money("0.00"),
    installments: 3,
    accountId: "a",
    cardId: "c",
  });
  assert.deepEqual(
    result.installments.map((x) => x.value),
    [3334, 3333, 3333],
  );
  assert.deepEqual(
    result.installments.map((x) => x.due),
    ["2028-02-14", "2028-03-14", "2028-04-14"],
  );
  assert.equal(result.endDate, "2028-12-31");
  assert.equal(result.scenario.projectedBalance, 90000);
  assert.ok(result.warnings.some((x) => x.includes("limite")));
});

test("agrega parcela à fatura existente e considera entrada separada", () => {
  const snapshot = sample();
  snapshot.sources.expenses.push({
    id: "e",
    value: "200.00",
    installmentTotal: null,
    startDate: "2028-01-01",
    durationInMonths: 1,
    frequency: "One-time",
    paymentType: "Cartão de Crédito",
    plannedAccountId: null,
    cardId: "c",
    purchaseAt: null,
  });
  const result = simulatePurchase(snapshot, {
    date: "2028-01-03",
    method: "card",
    amount: money("100.00"),
    entry: money("20.00"),
    installments: 1,
    accountId: "a",
    cardId: "c",
  });
  assert.equal(result.baseline.projectedBalance, 80000);
  assert.equal(result.scenario.projectedBalance, 70000);
});

test("rejeita condições ausentes ou inconsistentes", () => {
  const snapshot = sample();
  const input = {
    date: "2028-01-03",
    method: "card",
    amount: money("100.00"),
    entry: money("0.00"),
    installments: 1,
    accountId: "a",
    cardId: "c",
  };
  assert.throws(
    () => simulatePurchase(snapshot, { ...input, date: "2027-01-01" }),
    /data futura/i,
  );
  assert.throws(
    () => simulatePurchase(snapshot, { ...input, cardId: "ausente" }),
    /cartão/i,
  );
  assert.throws(
    () => simulatePurchase(snapshot, { ...input, entry: money("100.00") }),
    /entrada/i,
  );
});
test("compara valor integral financiado com limite informado", () => {
  const input = {
    date: "2028-01-07",
    method: "card",
    amount: money("100.00"),
    entry: money("20.00"),
    installments: 3,
    accountId: "a",
    cardId: "c",
  };
  assert.equal(
    simulatePurchase(sample(), { ...input, availableLimit: money("79.99") })
      .limitInsufficient,
    true,
  );
  assert.equal(
    simulatePurchase(sample(), { ...input, availableLimit: money("80.00") })
      .limitInsufficient,
    false,
  );
});
