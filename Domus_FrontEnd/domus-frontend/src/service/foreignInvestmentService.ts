import { supabase } from "../lib/supabase";
import { parseForeignSnapshot } from "../../../../shared/financial-intelligence/foreign";

export const foreignInvestmentService = {
  async snapshot() {
    const { data, error } = await supabase.rpc(
      "domus_foreign_investments_snapshot",
    );
    if (error) throw error;
    return parseForeignSnapshot(data);
  },
  async openWallet(opening: string) {
    const { error } = await supabase.rpc("domus_create_foreign_wallet", {
      p_opening_usd: opening,
    });
    if (error) throw error;
  },
  async adjustWallet(value: string, key: string) {
    const { error } = await supabase.rpc("domus_adjust_foreign_wallet", {
      p_confirmed_usd: value,
      p_request_key: key,
    });
    if (error) throw error;
  },
  async buyUsd(input: {
    accountId: string;
    brl: string;
    usd: string;
    date: string;
    key: string;
  }) {
    const { error } = await supabase.rpc("domus_buy_usd", {
      p_account_id: input.accountId,
      p_brl_amount: input.brl,
      p_usd_amount: input.usd,
      p_date: input.date,
      p_request_key: input.key,
    });
    if (error) throw error;
  },
  async reverseBuy(id: string, key: string) {
    const { error } = await supabase.rpc("domus_reverse_usd_purchase", {
      p_id: id,
      p_request_key: key,
    });
    if (error) throw error;
  },
  async createAsset(input: {
    name: string;
    symbol: string;
    kind: string;
    quantity: string | null;
    value: string;
    date: string;
    spent: string;
    purchaseDate: string | null;
    key: string;
  }) {
    const { error } = await supabase.rpc("domus_create_foreign_asset", {
      p_name: input.name,
      p_symbol: input.symbol || null,
      p_kind: input.kind,
      p_quantity: input.quantity,
      p_value_usd: input.value,
      p_date: input.date,
      p_spent_usd: input.spent,
      p_purchase_date: input.purchaseDate,
      p_request_key: input.key,
    });
    if (error) throw error;
  },
  async removeAsset(id: string, key: string) {
    const { error } = await supabase.rpc("domus_remove_foreign_asset", {
      p_asset_id: id,
      p_request_key: key,
    });
    if (error) throw error;
  },
  async updateValue(id: string, value: string, date: string, key: string) {
    const { error } = await supabase.rpc("domus_update_foreign_asset_value", {
      p_asset_id: id,
      p_value_usd: value,
      p_date: date,
      p_request_key: key,
    });
    if (error) throw error;
  },
};
