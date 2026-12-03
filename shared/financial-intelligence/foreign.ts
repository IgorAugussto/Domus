import { parseCentavos, sumCentavos, type Centavos } from "./index";

export interface ForeignAsset {
  id: string;
  name: string;
  symbol: string | null;
  kind: "stock" | "etf" | "fund" | "other";
  quantity: string | null;
  valueUsd: string;
  valuationDate: string;
  spentUsd: string;
}
export interface ForeignOperation {
  id: string;
  kind:
    "buy_usd" | "buy_asset" | "reverse_buy" | "reverse_asset" | "adjust_usd";
  usdDelta: string;
  brlDelta: string | null;
  accountId: string | null;
  assetId: string | null;
  confirmedUsd: string | null;
  date: string;
  reversalOf: string | null;
  reversed: boolean;
}
export interface ForeignSnapshot {
  wallet: { openingUsd: string; balanceUsd: string } | null;
  assets: ForeignAsset[];
  operations: ForeignOperation[];
}
function obj(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Dados da carteira internacional inválidos.");
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== "string" || !value)
    throw new Error("Dados da carteira internacional incompletos.");
  return value;
}
function nullable(value: unknown): string | null {
  if (value === null) return null;
  return text(value);
}
function money(value: unknown): string {
  const v = text(value);
  if (parseCentavos(v) === null)
    throw new Error("Valor inválido na carteira internacional.");
  return v;
}
export function parseForeignSnapshot(value: unknown): ForeignSnapshot {
  const data = obj(value);
  if (!Array.isArray(data.assets) || !Array.isArray(data.operations))
    throw new Error("Dados da carteira internacional incompletos.");
  let wallet: ForeignSnapshot["wallet"] = null;
  if (data.wallet !== null) {
    const w = obj(data.wallet);
    wallet = {
      openingUsd: money(w.openingUsd),
      balanceUsd: money(w.balanceUsd),
    };
  }
  const assets = data.assets.map((value) => {
    const a = obj(value),
      kind = text(a.kind);
    if (!["stock", "etf", "fund", "other"].includes(kind))
      throw new Error("Tipo de ativo desconhecido.");
    return {
      id: text(a.id),
      name: text(a.name),
      symbol: nullable(a.symbol),
      kind: kind as ForeignAsset["kind"],
      quantity: nullable(a.quantity),
      valueUsd: money(a.valueUsd),
      valuationDate: text(a.valuationDate),
      spentUsd: money(a.spentUsd),
    };
  });
  const operations = data.operations.map((value) => {
    const m = obj(value),
      kind = text(m.kind);
    if (
      ![
        "buy_usd",
        "buy_asset",
        "reverse_buy",
        "reverse_asset",
        "adjust_usd",
      ].includes(kind) ||
      typeof m.reversed !== "boolean"
    )
      throw new Error("Movimentação internacional inválida.");
    return {
      id: text(m.id),
      kind: kind as ForeignOperation["kind"],
      usdDelta: money(m.usdDelta),
      brlDelta: m.brlDelta === null ? null : money(m.brlDelta),
      accountId: nullable(m.accountId),
      assetId: nullable(m.assetId),
      confirmedUsd: m.confirmedUsd === null ? null : money(m.confirmedUsd),
      date: text(m.date),
      reversalOf: nullable(m.reversalOf),
      reversed: m.reversed,
    };
  });
  return { wallet, assets, operations };
}
export function foreignAssetTotal(
  items: readonly ForeignAsset[],
): Centavos | null {
  return sumCentavos(items.map((item) => parseCentavos(item.valueUsd)!));
}
