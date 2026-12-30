import { supabase } from "@/lib/supabase";
import type {
  PayrollEntryStatus,
  PayrollEntryType,
  ScheduleType,
  ShiftPeriod,
  VehicleCostCategory,
  VehicleCostStatus,
  VehicleCostType,
  VehicleOwnershipType,
  VehicleRentalPeriod,
  VehicleType,
} from "@/lib/employmentAndVehicles";

export type EmploymentConfig = {
  id: string;
  employer_name: string;
  role_title: string;
  base_salary: number;
  night_shift_bonus: number;
  overtime_rate: number;
  benefits_amount: number;
  default_discounts: number;
  schedule_type: ScheduleType;
  schedule_reference_date: string;
  shift_period: ShiftPeriod;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type PayrollEntry = {
  id: string;
  employment_id: string;
  reference_month: string;
  entry_type: PayrollEntryType;
  description: string;
  quantity: number | null;
  amount: number;
  due_date: string | null;
  paid_date: string | null;
  status: PayrollEntryStatus;
  account_id: string | null;
  notes: string | null;
  created_at: string;
};

export type Vehicle = {
  id: string;
  name: string;
  vehicle_type: VehicleType;
  plate: string | null;
  ownership_type: VehicleOwnershipType;
  rental_period: VehicleRentalPeriod | null;
  rental_amount: number;
  current_odometer_km: number;
  is_active: boolean;
  notes: string | null;
  created_at: string;
};

export type VehicleCost = {
  id: string;
  vehicle_id: string;
  cost_type: VehicleCostType;
  category: VehicleCostCategory;
  description: string;
  amount: number;
  odometer_km: number | null;
  due_date: string | null;
  paid_date: string | null;
  status: VehicleCostStatus;
  account_id: string | null;
  notes: string | null;
  created_at: string;
};

function toNum(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function normalizeEmploymentConfig(row: Record<string, unknown>): EmploymentConfig {
  return {
    id: String(row["id"]),
    employer_name: String(row["employer_name"] ?? ""),
    role_title: String(row["role_title"] ?? ""),
    base_salary: toNum(row["base_salary"]),
    night_shift_bonus: toNum(row["night_shift_bonus"]),
    overtime_rate: toNum(row["overtime_rate"]),
    benefits_amount: toNum(row["benefits_amount"]),
    default_discounts: toNum(row["default_discounts"]),
    schedule_type: (row["schedule_type"] as ScheduleType) ?? "12x36",
    schedule_reference_date: String(row["schedule_reference_date"]).slice(0, 10),
    shift_period: (row["shift_period"] as ShiftPeriod) ?? "day",
    is_active: Boolean(row["is_active"] ?? true),
    created_at: String(row["created_at"]),
    updated_at: String(row["updated_at"]),
  };
}

function normalizePayrollEntry(row: Record<string, unknown>): PayrollEntry {
  return {
    id: String(row["id"]),
    employment_id: String(row["employment_id"]),
    reference_month: String(row["reference_month"]),
    entry_type: (row["entry_type"] as PayrollEntryType) ?? "salary",
    description: String(row["description"]),
    quantity: row["quantity"] != null ? toNum(row["quantity"]) : null,
    amount: toNum(row["amount"]),
    due_date: row["due_date"] ? String(row["due_date"]).slice(0, 10) : null,
    paid_date: row["paid_date"] ? String(row["paid_date"]).slice(0, 10) : null,
    status: (row["status"] as PayrollEntryStatus) ?? "expected",
    account_id: row["account_id"] ? String(row["account_id"]) : null,
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeVehicle(row: Record<string, unknown>): Vehicle {
  return {
    id: String(row["id"]),
    name: String(row["name"]),
    vehicle_type: (row["vehicle_type"] as VehicleType) ?? "motorcycle",
    plate: row["plate"] ? String(row["plate"]) : null,
    ownership_type: (row["ownership_type"] as VehicleOwnershipType) ?? "owned",
    rental_period: row["rental_period"]
      ? (row["rental_period"] as VehicleRentalPeriod)
      : null,
    rental_amount: toNum(row["rental_amount"]),
    current_odometer_km: toNum(row["current_odometer_km"]),
    is_active: Boolean(row["is_active"] ?? true),
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeVehicleCost(row: Record<string, unknown>): VehicleCost {
  return {
    id: String(row["id"]),
    vehicle_id: String(row["vehicle_id"]),
    cost_type: (row["cost_type"] as VehicleCostType) ?? "variable",
    category: (row["category"] as VehicleCostCategory) ?? "other",
    description: String(row["description"]),
    amount: toNum(row["amount"]),
    odometer_km: row["odometer_km"] != null ? toNum(row["odometer_km"]) : null,
    due_date: row["due_date"] ? String(row["due_date"]).slice(0, 10) : null,
    paid_date: row["paid_date"] ? String(row["paid_date"]).slice(0, 10) : null,
    status: (row["status"] as VehicleCostStatus) ?? "pending",
    account_id: row["account_id"] ? String(row["account_id"]) : null,
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

// ============ EMPLOYMENT CONFIGS ============

export async function fetchEmploymentConfigs(): Promise<EmploymentConfig[]> {
  const { data, error } = await supabase
    .from("employment_configs")
    .select("*")
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeEmploymentConfig(row as Record<string, unknown>));
}

export async function createEmploymentConfig(input: {
  employer_name: string;
  role_title: string;
  base_salary: number;
  night_shift_bonus: number;
  overtime_rate: number;
  benefits_amount: number;
  default_discounts: number;
  schedule_type: ScheduleType;
  schedule_reference_date: string;
  shift_period: ShiftPeriod;
  is_active: boolean;
}): Promise<EmploymentConfig> {
  const { data, error } = await supabase
    .from("employment_configs")
    .insert(input)
    .select("*")
    .single();
  if (error) throw error;
  return normalizeEmploymentConfig(data as Record<string, unknown>);
}

export async function updateEmploymentConfig(
  id: string,
  input: {
    employer_name: string;
    role_title: string;
    base_salary: number;
    night_shift_bonus: number;
    overtime_rate: number;
    benefits_amount: number;
    default_discounts: number;
    schedule_type: ScheduleType;
    schedule_reference_date: string;
    shift_period: ShiftPeriod;
    is_active: boolean;
  },
): Promise<void> {
  const { error } = await supabase.from("employment_configs").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteEmploymentConfig(id: string): Promise<void> {
  const { error } = await supabase.from("employment_configs").delete().eq("id", id);
  if (error) throw error;
}

// ============ PAYROLL ENTRIES ============

export async function fetchPayrollEntries(input?: {
  employmentId?: string;
  referenceMonth?: string;
}): Promise<PayrollEntry[]> {
  let query = supabase
    .from("payroll_entries")
    .select("*")
    .order("reference_month", { ascending: false })
    .order("due_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (input?.employmentId) query = query.eq("employment_id", input.employmentId);
  if (input?.referenceMonth) query = query.eq("reference_month", input.referenceMonth);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => normalizePayrollEntry(row as Record<string, unknown>));
}

export async function createPayrollEntry(input: {
  employment_id: string;
  reference_month: string;
  entry_type: PayrollEntryType;
  description: string;
  quantity: number | null;
  amount: number;
  due_date: string | null;
  paid_date: string | null;
  status: PayrollEntryStatus;
  account_id: string | null;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("payroll_entries").insert(input);
  if (error) throw error;
}

export async function updatePayrollEntry(
  id: string,
  input: Partial<{
    employment_id: string;
    reference_month: string;
    entry_type: PayrollEntryType;
    description: string;
    quantity: number | null;
    amount: number;
    due_date: string | null;
    paid_date: string | null;
    status: PayrollEntryStatus;
    account_id: string | null;
    notes: string | null;
  }>,
): Promise<void> {
  const { error } = await supabase.from("payroll_entries").update(input).eq("id", id);
  if (error) throw error;
}

export async function deletePayrollEntry(id: string): Promise<void> {
  const { error } = await supabase.from("payroll_entries").delete().eq("id", id);
  if (error) throw error;
}

// ============ VEHICLES ============

export async function fetchVehicles(): Promise<Vehicle[]> {
  const { data, error } = await supabase
    .from("vehicles")
    .select("*")
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeVehicle(row as Record<string, unknown>));
}

export async function createVehicle(input: {
  name: string;
  vehicle_type: VehicleType;
  plate: string | null;
  ownership_type: VehicleOwnershipType;
  rental_period: VehicleRentalPeriod | null;
  rental_amount: number;
  current_odometer_km: number;
  is_active: boolean;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("vehicles").insert({
    ...input,
    rental_period: input.ownership_type === "rented" ? input.rental_period : null,
    rental_amount: input.ownership_type === "rented" ? input.rental_amount : 0,
  });
  if (error) throw error;
}

export async function updateVehicle(
  id: string,
  input: {
    name: string;
    vehicle_type: VehicleType;
    plate: string | null;
    ownership_type: VehicleOwnershipType;
    rental_period: VehicleRentalPeriod | null;
    rental_amount: number;
    current_odometer_km: number;
    is_active: boolean;
    notes: string | null;
  },
): Promise<void> {
  const { error } = await supabase
    .from("vehicles")
    .update({
      ...input,
      rental_period: input.ownership_type === "rented" ? input.rental_period : null,
      rental_amount: input.ownership_type === "rented" ? input.rental_amount : 0,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteVehicle(id: string): Promise<void> {
  const { error } = await supabase.from("vehicles").delete().eq("id", id);
  if (error) throw error;
}

// ============ VEHICLE COSTS ============

export async function fetchVehicleCosts(vehicleId?: string): Promise<VehicleCost[]> {
  let query = supabase
    .from("vehicle_costs")
    .select("*")
    .order("due_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (vehicleId) query = query.eq("vehicle_id", vehicleId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => normalizeVehicleCost(row as Record<string, unknown>));
}

export async function createVehicleCost(input: {
  vehicle_id: string;
  cost_type: VehicleCostType;
  category: VehicleCostCategory;
  description: string;
  amount: number;
  odometer_km: number | null;
  due_date: string | null;
  paid_date: string | null;
  status: VehicleCostStatus;
  account_id: string | null;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("vehicle_costs").insert(input);
  if (error) throw error;
}

export async function updateVehicleCost(
  id: string,
  input: Partial<{
    vehicle_id: string;
    cost_type: VehicleCostType;
    category: VehicleCostCategory;
    description: string;
    amount: number;
    odometer_km: number | null;
    due_date: string | null;
    paid_date: string | null;
    status: VehicleCostStatus;
    account_id: string | null;
    notes: string | null;
  }>,
): Promise<void> {
  const { error } = await supabase.from("vehicle_costs").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteVehicleCost(id: string): Promise<void> {
  const { error } = await supabase.from("vehicle_costs").delete().eq("id", id);
  if (error) throw error;
}
