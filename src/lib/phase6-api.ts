import { supabase } from "@/lib/supabase";
import type {
  BudgetPeriodType,
  FinancialGoalPriority,
  FinancialGoalStatus,
  FinancialGoalType,
  GoalEntryType,
} from "@/lib/financialPlanning";

export type FinancialGoal = {
  id: string;
  name: string;
  category: string;
  goal_type: FinancialGoalType;
  target_amount: number;
  current_amount: number;
  monthly_target: number;
  target_date: string | null;
  priority: FinancialGoalPriority;
  status: FinancialGoalStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type FinancialGoalContribution = {
  id: string;
  goal_id: string;
  account_id: string | null;
  entry_type: GoalEntryType;
  amount: number;
  contribution_date: string;
  notes: string | null;
  created_at: string;
};

export type BudgetPlan = {
  id: string;
  period_type: BudgetPeriodType;
  reference_period: string;
  expected_income: number;
  expected_expenses: number;
  expected_debt_payments: number;
  planned_savings: number;
  planned_goals: number;
  notes: string | null;
  updated_at: string;
};

export type FinancialScenario = {
  id: string;
  name: string;
  monthly_income_delta: number;
  monthly_expense_delta: number;
  monthly_saving_amount: number;
  months_horizon: number;
  annual_yield_rate: number;
  notes: string | null;
  created_at: string;
};

function toNum(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function normalizeGoal(row: Record<string, unknown>): FinancialGoal {
  return {
    id: String(row["id"]),
    name: String(row["name"]),
    category: String(row["category"] ?? ""),
    goal_type: (row["goal_type"] as FinancialGoalType) ?? "savings",
    target_amount: toNum(row["target_amount"]),
    current_amount: toNum(row["current_amount"]),
    monthly_target: toNum(row["monthly_target"]),
    target_date: row["target_date"] ? String(row["target_date"]).slice(0, 10) : null,
    priority: (row["priority"] as FinancialGoalPriority) ?? "medium",
    status: (row["status"] as FinancialGoalStatus) ?? "in_progress",
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
    updated_at: String(row["updated_at"]),
  };
}

function normalizeContribution(row: Record<string, unknown>): FinancialGoalContribution {
  return {
    id: String(row["id"]),
    goal_id: String(row["goal_id"]),
    account_id: row["account_id"] ? String(row["account_id"]) : null,
    entry_type: (row["entry_type"] as GoalEntryType) ?? "deposit",
    amount: toNum(row["amount"]),
    contribution_date: String(row["contribution_date"]).slice(0, 10),
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeBudgetPlan(row: Record<string, unknown>): BudgetPlan {
  return {
    id: String(row["id"]),
    period_type: (row["period_type"] as BudgetPeriodType) ?? "monthly",
    reference_period: String(row["reference_period"]),
    expected_income: toNum(row["expected_income"]),
    expected_expenses: toNum(row["expected_expenses"]),
    expected_debt_payments: toNum(row["expected_debt_payments"]),
    planned_savings: toNum(row["planned_savings"]),
    planned_goals: toNum(row["planned_goals"]),
    notes: row["notes"] ? String(row["notes"]) : null,
    updated_at: String(row["updated_at"]),
  };
}

function normalizeScenario(row: Record<string, unknown>): FinancialScenario {
  return {
    id: String(row["id"]),
    name: String(row["name"]),
    monthly_income_delta: toNum(row["monthly_income_delta"]),
    monthly_expense_delta: toNum(row["monthly_expense_delta"]),
    monthly_saving_amount: toNum(row["monthly_saving_amount"]),
    months_horizon: Math.max(1, Math.round(toNum(row["months_horizon"]))),
    annual_yield_rate: toNum(row["annual_yield_rate"]),
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

// ============ FINANCIAL GOALS ============

export async function fetchFinancialGoals(): Promise<FinancialGoal[]> {
  const { data, error } = await supabase
    .from("financial_goals")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => normalizeGoal(r as Record<string, unknown>));
}

export async function createFinancialGoal(input: {
  name: string;
  category: string;
  goal_type: FinancialGoalType;
  target_amount: number;
  monthly_target: number;
  target_date: string | null;
  priority: FinancialGoalPriority;
  status: FinancialGoalStatus;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("financial_goals").insert(input);
  if (error) throw error;
}

export async function updateFinancialGoal(
  id: string,
  input: {
    name: string;
    category: string;
    goal_type: FinancialGoalType;
    target_amount: number;
    monthly_target: number;
    target_date: string | null;
    priority: FinancialGoalPriority;
    status: FinancialGoalStatus;
    notes: string | null;
  },
): Promise<void> {
  const { error } = await supabase.from("financial_goals").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteFinancialGoal(id: string): Promise<void> {
  const { error } = await supabase.from("financial_goals").delete().eq("id", id);
  if (error) throw error;
}

// ============ FINANCIAL GOAL CONTRIBUTIONS ============

export async function fetchFinancialGoalContributions(
  goalId?: string,
): Promise<FinancialGoalContribution[]> {
  let query = supabase
    .from("financial_goal_contributions")
    .select("*")
    .order("contribution_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (goalId) query = query.eq("goal_id", goalId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((r) => normalizeContribution(r as Record<string, unknown>));
}

export async function createFinancialGoalContribution(input: {
  goal_id: string;
  account_id: string | null;
  entry_type: GoalEntryType;
  amount: number;
  contribution_date: string;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("financial_goal_contributions").insert(input);
  if (error) throw error;
}

export async function deleteFinancialGoalContribution(id: string): Promise<void> {
  const { error } = await supabase.from("financial_goal_contributions").delete().eq("id", id);
  if (error) throw error;
}

// ============ BUDGET PLANS ============

export async function fetchBudgetPlans(): Promise<BudgetPlan[]> {
  const { data, error } = await supabase
    .from("budget_plans")
    .select("*")
    .order("reference_period", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => normalizeBudgetPlan(r as Record<string, unknown>));
}

export async function upsertBudgetPlan(input: {
  period_type: BudgetPeriodType;
  reference_period: string;
  expected_income: number;
  expected_expenses: number;
  expected_debt_payments: number;
  planned_savings: number;
  planned_goals: number;
  notes: string | null;
}): Promise<BudgetPlan> {
  const { data, error } = await supabase
    .from("budget_plans")
    .upsert(input, { onConflict: "user_id,period_type,reference_period" })
    .select("*")
    .single();
  if (error) throw error;
  return normalizeBudgetPlan(data as Record<string, unknown>);
}

// ============ FINANCIAL SCENARIOS ============

export async function fetchFinancialScenarios(): Promise<FinancialScenario[]> {
  const { data, error } = await supabase
    .from("financial_scenarios")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => normalizeScenario(r as Record<string, unknown>));
}

export async function createFinancialScenario(input: {
  name: string;
  monthly_income_delta: number;
  monthly_expense_delta: number;
  monthly_saving_amount: number;
  months_horizon: number;
  annual_yield_rate: number;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("financial_scenarios").insert(input);
  if (error) throw error;
}

export async function deleteFinancialScenario(id: string): Promise<void> {
  const { error } = await supabase.from("financial_scenarios").delete().eq("id", id);
  if (error) throw error;
}
