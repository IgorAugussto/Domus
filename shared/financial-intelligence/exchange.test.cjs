const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fetchDollarQuote } = require(process.env.DOMUS_EXCHANGE_TEST_MODULE);
test("consulta última cotação, inclusive em final de semana, e preserva data informada pela fonte", async () => {
  let called = "";
  const result = await fetchDollarQuote("2026-11-29", async (url) => {
    called = url;
    return {
      ok: true,
      json: async () => ({
        value: [
          {
            cotacaoCompra: 5.54,
            cotacaoVenda: 5.55,
            dataHoraCotacao: "2026-11-27 13:00:00",
          },
        ],
      }),
    };
  });
  assert.equal(result.sell, 5.55);
  assert.equal(result.quotedAt, "2026-11-27 13:00:00");
  assert.match(decodeURIComponent(called), /11-15-2026/);
  assert.match(decodeURIComponent(called), /11-29-2026/);
});
test("falha de rede, data inválida e valor ausente não viram cotação zero", async () => {
  await assert.rejects(
    () => fetchDollarQuote("2026-02-29", async () => {}),
    /inválida/,
  );
  await assert.rejects(
    () => fetchDollarQuote("2026-11-29", async () => ({ ok: false })),
    /não foi possível/i,
  );
  await assert.rejects(
    () =>
      fetchDollarQuote("2026-11-29", async () => ({
        ok: true,
        json: async () => ({ value: [] }),
      })),
    /nenhuma/i,
  );
});
