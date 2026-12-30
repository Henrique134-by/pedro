import { supabase } from "@/lib/supabase";
import type {
  DebtStatus,
  EmploymentEntryStatus,
  EmploymentEntryType,
  FinanceScope,
  ShiftType,
  TransactionStatus,
  TransactionType,
} from "@/lib/personalFinance";

export type EmploymentSettings = {
  id: string;
  company_name: string;
  role_title: string;
  base_salary: number;
  night_shift_bonus: number;
  overtime_rate: number;
  benefits_amount: number;
  default_discounts: number;
  shift_start_date: string;
  shift_type: ShiftType;
  updated_at: string;
};

export type EmploymentEntry = {
  id: string;
  reference_month: string;
  entry_type: EmploymentEntryType;
  description: string;
  amount: number;
  due_date: string | null;
  paid_date: string | null;
  status: EmploymentEntryStatus;
  account_id: string | null;
  notes: string | null;
  created_at: string;
};

export type Category = {
  id: string;
  name: string;
  type: TransactionType;
  scope: FinanceScope;
  color: string | null;
  created_at: string;
};

export type Transaction = {
  id: string;
  account_id: string | null;
  category_id: string | null;
  scope: FinanceScope;
  type: TransactionType;
  description: string;
  amount: number;
  due_date: string;
  paid_date: string | null;
  status: TransactionStatus;
  notes: string | null;
  created_at: string;
};

export type AccountTransfer = {
  id: string;
  from_account_id: string;
  to_account_id: string;
  amount: number;
  transfer_date: string;
  description: string | null;
  notes: string | null;
  created_at: string;
};

export type Debt = {
  id: string;
  name: string;
  creditor: string | null;
  original_amount: number;
  remaining_balance: number;
  total_installments: number;
  installment_amount: number;
  first_due_date: string;
  status: DebtStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type DebtPayment = {
  id: string;
  debt_id: string;
  account_id: string | null;
  installment_number: number | null;
  amount: number;
  payment_date: string;
  notes: string | null;
  created_at: string;
};

export type MonthlyPlan = {
  id: string;
  reference_month: string;
  expected_income: number;
  expected_expenses: number;
  planned_savings: number;
  planned_goals: number;
  notes: string | null;
  updated_at: string;
};

function toNum(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function normalizeEmploymentSettings(row: Record<string, unknown>): EmploymentSettings {
  return {
    id: String(row["id"]),
    company_name: String(row["company_name"] ?? ""),
    role_title: String(row["role_title"] ?? ""),
    base_salary: toNum(row["base_salary"]),
    night_shift_bonus: toNum(row["night_shift_bonus"]),
    overtime_rate: toNum(row["overtime_rate"]),
    benefits_amount: toNum(row["benefits_amount"]),
    default_discounts: toNum(row["default_discounts"]),
    shift_start_date: String(row["shift_start_date"]).slice(0, 10),
    shift_type: (row["shift_type"] as ShiftType) ?? "day",
    updated_at: String(row["updated_at"]),
  };
}

function normalizeEmploymentEntry(row: Record<string, unknown>): EmploymentEntry {
  return {
    id: String(row["id"]),
    reference_month: String(row["reference_month"]),
    entry_type: (row["entry_type"] as EmploymentEntryType) ?? "salary",
    description: String(row["description"]),
    amount: toNum(row["amount"]),
    due_date: row["due_date"] ? String(row["due_date"]).slice(0, 10) : null,
    paid_date: row["paid_date"] ? String(row["paid_date"]).slice(0, 10) : null,
    status: (row["status"] as EmploymentEntryStatus) ?? "expected",
    account_id: row["account_id"] ? String(row["account_id"]) : null,
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeCategory(row: Record<string, unknown>): Category {
  return {
    id: String(row["id"]),
    name: String(row["name"]),
    type: (row["type"] as TransactionType) ?? "expense",
    scope: (row["scope"] as FinanceScope) ?? "personal",
    color: row["color"] ? String(row["color"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeTransaction(row: Record<string, unknown>): Transaction {
  return {
    id: String(row["id"]),
    account_id: row["account_id"] ? String(row["account_id"]) : null,
    category_id: row["category_id"] ? String(row["category_id"]) : null,
    scope: (row["scope"] as FinanceScope) ?? "personal",
    type: (row["type"] as TransactionType) ?? "expense",
    description: String(row["description"]),
    amount: toNum(row["amount"]),
    due_date: String(row["due_date"]).slice(0, 10),
    paid_date: row["paid_date"] ? String(row["paid_date"]).slice(0, 10) : null,
    status: (row["status"] as TransactionStatus) ?? "expected",
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeTransfer(row: Record<string, unknown>): AccountTransfer {
  return {
    id: String(row["id"]),
    from_account_id: String(row["from_account_id"]),
    to_account_id: String(row["to_account_id"]),
    amount: toNum(row["amount"]),
    transfer_date: String(row["transfer_date"]).slice(0, 10),
    description: row["description"] ? String(row["description"]) : null,
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeDebt(row: Record<string, unknown>): Debt {
  return {
    id: String(row["id"]),
    name: String(row["name"]),
    creditor: row["creditor"] ? String(row["creditor"]) : null,
    original_amount: toNum(row["original_amount"]),
    remaining_balance: toNum(row["remaining_balance"]),
    total_installments: Math.max(1, Math.round(toNum(row["total_installments"]))),
    installment_amount: toNum(row["installment_amount"]),
    first_due_date: String(row["first_due_date"]).slice(0, 10),
    status: (row["status"] as DebtStatus) ?? "active",
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
    updated_at: String(row["updated_at"]),
  };
}

function normalizeDebtPayment(row: Record<string, unknown>): DebtPayment {
  return {
    id: String(row["id"]),
    debt_id: String(row["debt_id"]),
    account_id: row["account_id"] ? String(row["account_id"]) : null,
    installment_number:
      row["installment_number"] != null ? Math.round(toNum(row["installment_number"])) : null,
    amount: toNum(row["amount"]),
    payment_date: String(row["payment_date"]).slice(0, 10),
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeMonthlyPlan(row: Record<string, unknown>): MonthlyPlan {
  return {
    id: String(row["id"]),
    reference_month: String(row["reference_month"]),
    expected_income: toNum(row["expected_income"]),
    expected_expenses: toNum(row["expected_expenses"]),
    planned_savings: toNum(row["planned_savings"]),
    planned_goals: toNum(row["planned_goals"]),
    notes: row["notes"] ? String(row["notes"]) : null,
    updated_at: String(row["updated_at"]),
  };
}

// ============ EMPLOYMENT SETTINGS ============

export async function fetchEmploymentSettings(): Promise<EmploymentSettings | null> {
  const { data, error } = await supabase.from("employment_settings").select("*").maybeSingle();
  if (error) throw error;
  return data ? normalizeEmploymentSettings(data as Record<string, unknown>) : null;
}

export async function upsertEmploymentSettings(input: {
  company_name: string;
  role_title: string;
  base_salary: number;
  night_shift_bonus: number;
  overtime_rate: number;
  benefits_amount: number;
  default_discounts: number;
  shift_start_date: string;
  shift_type: ShiftType;
}): Promise<EmploymentSettings> {
  const { data, error } = await supabase
    .from("employment_settings")
    .upsert(input, { onConflict: "user_id" })
    .select("*")
    .single();
  if (error) throw error;
  return normalizeEmploymentSettings(data as Record<string, unknown>);
}

// ============ EMPLOYMENT ENTRIES ============

export async function fetchEmploymentEntries(referenceMonth?: string): Promise<EmploymentEntry[]> {
  let query = supabase
    .from("employment_entries")
    .select("*")
    .order("reference_month", { ascending: false })
    .order("due_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (referenceMonth) query = query.eq("reference_month", referenceMonth);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => normalizeEmploymentEntry(row as Record<string, unknown>));
}

export async function createEmploymentEntry(input: {
  reference_month: string;
  entry_type: EmploymentEntryType;
  description: string;
  amount: number;
  due_date: string | null;
  paid_date: string | null;
  status: EmploymentEntryStatus;
  account_id: string | null;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("employment_entries").insert(input);
  if (error) throw error;
}

export async function updateEmploymentEntry(
  id: string,
  input: {
    reference_month: string;
    entry_type: EmploymentEntryType;
    description: string;
    amount: number;
    due_date: string | null;
    paid_date: string | null;
    status: EmploymentEntryStatus;
    account_id: string | null;
    notes: string | null;
  },
): Promise<void> {
  const { error } = await supabase.from("employment_entries").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteEmploymentEntry(id: string): Promise<void> {
  const { error } = await supabase.from("employment_entries").delete().eq("id", id);
  if (error) throw error;
}

// ============ CATEGORIES ============

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .order("scope", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeCategory(row as Record<string, unknown>));
}

export async function createCategory(input: {
  name: string;
  type: TransactionType;
  scope: FinanceScope;
  color: string | null;
}): Promise<Category> {
  const { data, error } = await supabase.from("categories").insert(input).select("*").single();
  if (error) throw error;
  return normalizeCategory(data as Record<string, unknown>);
}

export async function deleteCategory(id: string): Promise<void> {
  const { error } = await supabase.from("categories").delete().eq("id", id);
  if (error) throw error;
}

// ============ TRANSACTIONS ============

export async function fetchTransactions(): Promise<Transaction[]> {
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .order("due_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeTransaction(row as Record<string, unknown>));
}

export async function createTransaction(input: {
  account_id: string | null;
  category_id: string | null;
  scope: FinanceScope;
  type: TransactionType;
  description: string;
  amount: number;
  due_date: string;
  paid_date: string | null;
  status: TransactionStatus;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("transactions").insert(input);
  if (error) throw error;
}

export async function updateTransaction(
  id: string,
  input: Partial<{
    account_id: string | null;
    category_id: string | null;
    scope: FinanceScope;
    type: TransactionType;
    description: string;
    amount: number;
    due_date: string;
    paid_date: string | null;
    status: TransactionStatus;
    notes: string | null;
  }>,
): Promise<void> {
  const { error } = await supabase.from("transactions").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteTransaction(id: string): Promise<void> {
  const { error } = await supabase.from("transactions").delete().eq("id", id);
  if (error) throw error;
}

// ============ ACCOUNT TRANSFERS ============

export async function fetchAccountTransfers(): Promise<AccountTransfer[]> {
  const { data, error } = await supabase
    .from("account_transfers")
    .select("*")
    .order("transfer_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeTransfer(row as Record<string, unknown>));
}

export async function createAccountTransfer(input: {
  from_account_id: string;
  to_account_id: string;
  amount: number;
  transfer_date: string;
  description: string | null;
  notes: string | null;
}): Promise<void> {
  if (input.from_account_id === input.to_account_id) {
    throw new Error("A conta de origem e a conta de destino precisam ser diferentes.");
  }
  const { error } = await supabase.from("account_transfers").insert(input);
  if (error) throw error;
}

export async function deleteAccountTransfer(id: string): Promise<void> {
  const { error } = await supabase.from("account_transfers").delete().eq("id", id);
  if (error) throw error;
}

// ============ DEBTS & PAYMENTS ============

export async function fetchDebts(): Promise<Debt[]> {
  const { data, error } = await supabase
    .from("debts")
    .select("*")
    .order("status", { ascending: true })
    .order("first_due_date", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeDebt(row as Record<string, unknown>));
}

export async function createDebt(input: {
  name: string;
  creditor: string | null;
  original_amount: number;
  total_installments: number;
  installment_amount: number;
  first_due_date: string;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("debts").insert({
    ...input,
    remaining_balance: input.original_amount,
    status: "active",
  });
  if (error) throw error;
}

export async function updateDebt(
  id: string,
  input: {
    name: string;
    creditor: string | null;
    original_amount: number;
    total_installments: number;
    installment_amount: number;
    first_due_date: string;
    notes: string | null;
  },
): Promise<void> {
  const { error } = await supabase.from("debts").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteDebt(id: string): Promise<void> {
  const { error } = await supabase.from("debts").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchDebtPayments(debtId?: string): Promise<DebtPayment[]> {
  let query = supabase
    .from("debt_payments")
    .select("*")
    .order("payment_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (debtId) query = query.eq("debt_id", debtId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => normalizeDebtPayment(row as Record<string, unknown>));
}

export async function createDebtPayment(input: {
  debt_id: string;
  account_id: string | null;
  installment_number: number | null;
  amount: number;
  payment_date: string;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("debt_payments").insert(input);
  if (error) throw error;
}

export async function deleteDebtPayment(id: string): Promise<void> {
  const { error } = await supabase.from("debt_payments").delete().eq("id", id);
  if (error) throw error;
}

// ============ MONTHLY PLANS ============

export async function fetchMonthlyPlans(): Promise<MonthlyPlan[]> {
  const { data, error } = await supabase
    .from("monthly_plans")
    .select("*")
    .order("reference_month", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeMonthlyPlan(row as Record<string, unknown>));
}

export async function upsertMonthlyPlan(input: {
  reference_month: string;
  expected_income: number;
  expected_expenses: number;
  planned_savings: number;
  planned_goals: number;
  notes: string | null;
}): Promise<MonthlyPlan> {
  const { data, error } = await supabase
    .from("monthly_plans")
    .upsert(input, { onConflict: "user_id,reference_month" })
    .select("*")
    .single();
  if (error) throw error;
  return normalizeMonthlyPlan(data as Record<string, unknown>);
}
