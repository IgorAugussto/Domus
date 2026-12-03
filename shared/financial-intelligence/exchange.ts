export interface DollarQuote {
  buy: number;
  sell: number;
  quotedAt: string;
  source: "Banco Central (PTAX)";
}

/** Fetches public data only. The caller supplies a local reference date and fetch implementation. */
export async function fetchDollarQuote(
  referenceDate: string,
  fetcher: typeof fetch = fetch,
): Promise<DollarQuote> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(referenceDate))
    throw new Error("Data de referência inválida.");
  const [year, month, day] = referenceDate.split("-").map(Number);
  const end = new Date(Date.UTC(year, month - 1, day));
  if (
    end.getUTCFullYear() !== year ||
    end.getUTCMonth() !== month - 1 ||
    end.getUTCDate() !== day
  )
    throw new Error("Data de referência inválida.");
  const start = new Date(end.getTime() - 14 * 86400000);
  const format = (d: Date) =>
    `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}-${d.getUTCFullYear()}`;
  const params = [
    ["@dataInicial", `'${format(start)}'`],
    ["@dataFinalCotacao", `'${format(end)}'`],
    ["$format", "json"],
    ["$orderby", "dataHoraCotacao desc"],
    ["$top", "1"],
  ]
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
    )
    .join("&");
  const url = `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?${params}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  let response: Response;
  try {
    response = await fetcher(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok)
    throw new Error("Não foi possível consultar o Banco Central.");
  const data: unknown = await response.json();
  if (
    !data ||
    typeof data !== "object" ||
    !("value" in data) ||
    !Array.isArray(data.value) ||
    data.value.length === 0
  )
    throw new Error("Nenhuma cotação recente disponível.");
  const latest = data.value[0] as Record<string, unknown>;
  if (
    typeof latest.cotacaoCompra !== "number" ||
    !Number.isFinite(latest.cotacaoCompra) ||
    latest.cotacaoCompra <= 0 ||
    typeof latest.cotacaoVenda !== "number" ||
    !Number.isFinite(latest.cotacaoVenda) ||
    latest.cotacaoVenda <= 0 ||
    typeof latest.dataHoraCotacao !== "string" ||
    !/^\d{4}-\d{2}-\d{2}/.test(latest.dataHoraCotacao)
  )
    throw new Error("Resposta de cotação inválida.");
  return {
    buy: latest.cotacaoCompra,
    sell: latest.cotacaoVenda,
    quotedAt: latest.dataHoraCotacao,
    source: "Banco Central (PTAX)",
  };
}
