import { supabase } from "../lib/supabase";

export interface TitheIncome {
  movement_id: number;
  amount: string;
  effective_date: string;
  source_month: string | null;
  income_id: number | null;
  description: string;
  category: string;
  tithe_id: number | null;
  outgoing_id: number | null;
  tithe_amount: string | null;
}

export const titheService = {
  async list(): Promise<TitheIncome[]> {
    const { data, error } = await supabase.rpc("domus_list_tithe_income");
    if (error) throw error;
    return (data ?? []) as TitheIncome[];
  },
  async generate(movementIds: number[]): Promise<number> {
    const { data, error } = await supabase.rpc("domus_generate_tithe", { p_movement_ids: movementIds });
    if (error) throw error;
    return Number(data);
  },
};
