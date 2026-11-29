import { supabase } from "../lib/supabase";
import { parsePolicySnapshot } from "../../../../shared/financial-intelligence/policy";

export const financialPolicyService = {
  async load() {
    const { data, error } = await supabase.rpc(
      "domus_financial_policy_snapshot",
    );
    if (error) throw error;
    return parsePolicySnapshot(data);
  },
  async savePolicy(input: {
    marginKind: "amount" | "percent" | null;
    marginValue: string | null;
    monthlyContribution: string | null;
    essentialMonthlyExpenses: string | null;
    reserveTargetMonths: number | null;
    reserveInUse: boolean;
  }) {
    const { error } = await supabase.rpc("domus_save_financial_policy", {
      p_margin_kind: input.marginKind,
      p_margin_value: input.marginValue,
      p_monthly_contribution: input.monthlyContribution,
      p_essential_expenses: input.essentialMonthlyExpenses,
      p_reserve_target_months: input.reserveTargetMonths,
      p_reserve_in_use: input.reserveInUse,
    });
    if (error) throw error;
  },
  async saveGoal(input: {
    id: string | null;
    name: string;
    amount: string;
    date: string | null;
    priority: "flexible" | "required";
    archived: boolean;
  }) {
    const { error } = await supabase.rpc("domus_save_financial_goal", {
      p_id: input.id,
      p_name: input.name,
      p_target_amount: input.amount,
      p_target_date: input.date,
      p_priority: input.priority,
      p_archived: input.archived,
    });
    if (error) throw error;
  },
  async setAllocation(input: {
    accountId: string;
    kind: "reserve" | "goal";
    goalId: string | null;
    amount: string;
  }) {
    const { error } = await supabase.rpc("domus_set_financial_allocation", {
      p_account_id: input.accountId,
      p_kind: input.kind,
      p_goal_id: input.goalId,
      p_amount: input.amount,
    });
    if (error) throw error;
  },
};
