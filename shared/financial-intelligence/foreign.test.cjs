const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseForeignSnapshot, foreignAssetTotal } = require(
  process.env.DOMUS_FOREIGN_TEST_MODULE,
);
test("não mistura dólares livres com valor manual de ativos nem presume valor ausente", () => {
  const snapshot = parseForeignSnapshot({
    wallet: { openingUsd: "0.00", balanceUsd: "40.00" },
    assets: [
      {
        id: "1",
        name: "ETF",
        symbol: "XYZ",
        kind: "etf",
        quantity: "1.5",
        valueUsd: "70.00",
        valuationDate: "2026-11-29",
        spentUsd: "60.00",
      },
    ],
    operations: [],
  });
  assert.equal(snapshot.wallet.balanceUsd, "40.00");
  assert.equal(foreignAssetTotal(snapshot.assets), 7000);
  assert.throws(
    () =>
      parseForeignSnapshot({
        wallet: null,
        assets: [
          {
            id: "1",
            name: "ETF",
            symbol: null,
            kind: "etf",
            quantity: null,
            valueUsd: null,
            valuationDate: "2026-11-29",
            spentUsd: "0.00",
          },
        ],
        operations: [],
      }),
    /incompletos/,
  );
});
