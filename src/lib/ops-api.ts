import { supabase } from "@/lib/supabase";
import type {
  CostAllocationMethod,
  DeliveryEntryStatus,
  DeliveryPlatform,
} from "@/lib/deliveryMetrics";

export type OwnershipType = "rented" | "owned";
export type RentalPeriod = "weekly" | "monthly";
export type CostType = "fixed" | "variable";
export type CostCategory =
  | "rental"
  | "oil_change"
  | "tires"
  | "parts"
  | "preventive_maintenance"
  | "corrective_maintenance"
  | "other";
export type CostStatus = "pending" | "paid";

export type Motorcycle = {
  id: string;
  name: string;
  plate: string | null;
  ownership_type: OwnershipType;
  rental_period: RentalPeriod | null;
  rental_amount: number;
  current_odometer_km: number;
  is_active: boolean;
  created_at: string;
};

export type MotorcycleCost = {
  id: string;
  motorcycle_id: string;
  cost_type: CostType;
  category: CostCategory;
  description: string;
  amount: number;
  due_date: string | null;
  paid_date: string | null;
  status: CostStatus;
  odometer_km: number | null;
  notes: string | null;
  created_at: string;
};

export type FuelEntry = {
  id: string;
  motorcycle_id: string;
  fueled_at: string;
  liters: number;
  price_per_liter: number;
  total_amount: number;
  odometer_km: number;
  full_tank: boolean;
  notes: string | null;
  created_at: string;
};

export type DeliveryShift = {
  id: string;
  motorcycle_id: string | null;
  shift_date: string;
  total_km: number;
  shared_fuel_cost: number;
  shared_fixed_cost: number;
  cost_allocation_method: CostAllocationMethod;
  notes: string | null;
  created_at: string;
};

export type DeliveryPlatformEntry = {
  id: string;
  shift_id: string;
  platform: DeliveryPlatform;
  start_time: string | null;
  end_time: string | null;
  worked_hours: number;
  deliveries_count: number;
  km_driven: number;
  base_earnings: number;
  bonus_incentives: number;
  tips: number;
  amount_received: number;
  amount_pending: number;
  status: DeliveryEntryStatus;
  created_at: string;
};

function toNum(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function normalizeMotorcycle(row: Record<string, unknown>): Motorcycle {
  return {
    id: String(row["id"]),
    name: String(row["name"]),
    plate: row["plate"] ? String(row["plate"]) : null,
    ownership_type: (row["ownership_type"] as OwnershipType) ?? "owned",
    rental_period: row["rental_period"] ? (row["rental_period"] as RentalPeriod) : null,
    rental_amount: toNum(row["rental_amount"]),
    current_odometer_km: toNum(row["current_odometer_km"]),
    is_active: Boolean(row["is_active"] ?? true),
    created_at: String(row["created_at"]),
  };
}

function normalizeCost(row: Record<string, unknown>): MotorcycleCost {
  return {
    id: String(row["id"]),
    motorcycle_id: String(row["motorcycle_id"]),
    cost_type: (row["cost_type"] as CostType) ?? "variable",
    category: (row["category"] as CostCategory) ?? "other",
    description: String(row["description"]),
    amount: toNum(row["amount"]),
    due_date: row["due_date"] ? String(row["due_date"]) : null,
    paid_date: row["paid_date"] ? String(row["paid_date"]) : null,
    status: (row["status"] as CostStatus) ?? "pending",
    odometer_km: row["odometer_km"] != null ? toNum(row["odometer_km"]) : null,
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeFuel(row: Record<string, unknown>): FuelEntry {
  return {
    id: String(row["id"]),
    motorcycle_id: String(row["motorcycle_id"]),
    fueled_at: String(row["fueled_at"]).slice(0, 10),
    liters: toNum(row["liters"]),
    price_per_liter: toNum(row["price_per_liter"]),
    total_amount: toNum(row["total_amount"]),
    odometer_km: toNum(row["odometer_km"]),
    full_tank: Boolean(row["full_tank"] ?? true),
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizeShift(row: Record<string, unknown>): DeliveryShift {
  return {
    id: String(row["id"]),
    motorcycle_id: row["motorcycle_id"] ? String(row["motorcycle_id"]) : null,
    shift_date: String(row["shift_date"]).slice(0, 10),
    total_km: toNum(row["total_km"]),
    shared_fuel_cost: toNum(row["shared_fuel_cost"]),
    shared_fixed_cost: toNum(row["shared_fixed_cost"]),
    cost_allocation_method:
      (row["cost_allocation_method"] as CostAllocationMethod) ?? "proportional_km",
    notes: row["notes"] ? String(row["notes"]) : null,
    created_at: String(row["created_at"]),
  };
}

function normalizePlatformEntry(row: Record<string, unknown>): DeliveryPlatformEntry {
  return {
    id: String(row["id"]),
    shift_id: String(row["shift_id"]),
    platform: (row["platform"] as DeliveryPlatform) ?? "ifood",
    start_time: row["start_time"] ? String(row["start_time"]).slice(0, 5) : null,
    end_time: row["end_time"] ? String(row["end_time"]).slice(0, 5) : null,
    worked_hours: toNum(row["worked_hours"]),
    deliveries_count: Math.round(toNum(row["deliveries_count"])),
    km_driven: toNum(row["km_driven"]),
    base_earnings: toNum(row["base_earnings"]),
    bonus_incentives: toNum(row["bonus_incentives"]),
    tips: toNum(row["tips"]),
    amount_received: toNum(row["amount_received"]),
    amount_pending: toNum(row["amount_pending"]),
    status: (row["status"] as DeliveryEntryStatus) ?? "pending",
    created_at: String(row["created_at"]),
  };
}

// ============ MOTORCYCLES ============

export async function fetchMotorcycles(): Promise<Motorcycle[]> {
  const { data, error } = await supabase
    .from("motorcycles")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeMotorcycle(row as Record<string, unknown>));
}

export async function createMotorcycle(input: {
  name: string;
  plate: string | null;
  ownership_type: OwnershipType;
  rental_period: RentalPeriod | null;
  rental_amount: number;
  current_odometer_km: number;
}): Promise<void> {
  const { error } = await supabase.from("motorcycles").insert({
    name: input.name,
    plate: input.plate,
    ownership_type: input.ownership_type,
    rental_period: input.ownership_type === "rented" ? input.rental_period : null,
    rental_amount: input.ownership_type === "rented" ? input.rental_amount : 0,
    current_odometer_km: input.current_odometer_km,
  });
  if (error) throw error;
}

export async function updateMotorcycle(
  id: string,
  input: {
    name: string;
    plate: string | null;
    ownership_type: OwnershipType;
    rental_period: RentalPeriod | null;
    rental_amount: number;
    current_odometer_km: number;
  },
): Promise<void> {
  const { error } = await supabase
    .from("motorcycles")
    .update({
      name: input.name,
      plate: input.plate,
      ownership_type: input.ownership_type,
      rental_period: input.ownership_type === "rented" ? input.rental_period : null,
      rental_amount: input.ownership_type === "rented" ? input.rental_amount : 0,
      current_odometer_km: input.current_odometer_km,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteMotorcycle(id: string): Promise<void> {
  const { error } = await supabase.from("motorcycles").delete().eq("id", id);
  if (error) throw error;
}

// ============ MOTORCYCLE COSTS ============

export async function fetchMotorcycleCosts(): Promise<MotorcycleCost[]> {
  const { data, error } = await supabase
    .from("motorcycle_costs")
    .select("*")
    .order("due_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeCost(row as Record<string, unknown>));
}

export async function createMotorcycleCost(input: {
  motorcycle_id: string;
  cost_type: CostType;
  category: CostCategory;
  description: string;
  amount: number;
  due_date: string | null;
  paid_date: string | null;
  status: CostStatus;
  odometer_km: number | null;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("motorcycle_costs").insert(input);
  if (error) throw error;
}

export async function updateMotorcycleCost(
  id: string,
  input: Partial<{
    motorcycle_id: string;
    cost_type: CostType;
    category: CostCategory;
    description: string;
    amount: number;
    due_date: string | null;
    paid_date: string | null;
    status: CostStatus;
    odometer_km: number | null;
    notes: string | null;
  }>,
): Promise<void> {
  const { error } = await supabase.from("motorcycle_costs").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteMotorcycleCost(id: string): Promise<void> {
  const { error } = await supabase.from("motorcycle_costs").delete().eq("id", id);
  if (error) throw error;
}

// ============ FUEL ENTRIES ============

export async function fetchFuelEntries(): Promise<FuelEntry[]> {
  const { data, error } = await supabase
    .from("fuel_entries")
    .select("*")
    .order("fueled_at", { ascending: false })
    .order("odometer_km", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeFuel(row as Record<string, unknown>));
}

export async function createFuelEntry(input: {
  motorcycle_id: string;
  fueled_at: string;
  liters: number;
  price_per_liter: number;
  total_amount: number;
  odometer_km: number;
  full_tank: boolean;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from("fuel_entries").insert(input);
  if (error) throw error;
}

export async function updateFuelEntry(
  id: string,
  input: {
    motorcycle_id: string;
    fueled_at: string;
    liters: number;
    price_per_liter: number;
    total_amount: number;
    odometer_km: number;
    full_tank: boolean;
    notes: string | null;
  },
): Promise<void> {
  const { error } = await supabase.from("fuel_entries").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteFuelEntry(id: string): Promise<void> {
  const { error } = await supabase.from("fuel_entries").delete().eq("id", id);
  if (error) throw error;
}

// ============ DELIVERY SHIFTS ============

export async function fetchDeliveryShifts(): Promise<DeliveryShift[]> {
  const { data, error } = await supabase
    .from("delivery_shifts")
    .select("*")
    .order("shift_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeShift(row as Record<string, unknown>));
}

export async function createDeliveryShift(input: {
  motorcycle_id: string | null;
  shift_date: string;
  total_km: number;
  shared_fuel_cost: number;
  shared_fixed_cost: number;
  cost_allocation_method: CostAllocationMethod;
  notes: string | null;
}): Promise<DeliveryShift> {
  const { data, error } = await supabase
    .from("delivery_shifts")
    .insert(input)
    .select("*")
    .single();
  if (error) throw error;
  return normalizeShift(data as Record<string, unknown>);
}

export async function updateDeliveryShift(
  id: string,
  input: {
    motorcycle_id: string | null;
    shift_date: string;
    total_km: number;
    shared_fuel_cost: number;
    shared_fixed_cost: number;
    cost_allocation_method: CostAllocationMethod;
    notes: string | null;
  },
): Promise<void> {
  const { error } = await supabase.from("delivery_shifts").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteDeliveryShift(id: string): Promise<void> {
  const { error } = await supabase.from("delivery_shifts").delete().eq("id", id);
  if (error) throw error;
}

// ============ DELIVERY PLATFORM ENTRIES ============

export async function fetchDeliveryPlatformEntries(): Promise<DeliveryPlatformEntry[]> {
  const { data, error } = await supabase
    .from("delivery_platform_entries")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalizePlatformEntry(row as Record<string, unknown>));
}

export async function createDeliveryPlatformEntry(input: {
  shift_id: string;
  platform: DeliveryPlatform;
  start_time: string | null;
  end_time: string | null;
  worked_hours: number;
  deliveries_count: number;
  km_driven: number;
  base_earnings: number;
  bonus_incentives: number;
  tips: number;
  amount_received: number;
  amount_pending: number;
  status: DeliveryEntryStatus;
}): Promise<void> {
  const { error } = await supabase.from("delivery_platform_entries").insert(input);
  if (error) throw error;
}

export async function updateDeliveryPlatformEntry(
  id: string,
  input: {
    platform: DeliveryPlatform;
    start_time: string | null;
    end_time: string | null;
    worked_hours: number;
    deliveries_count: number;
    km_driven: number;
    base_earnings: number;
    bonus_incentives: number;
    tips: number;
    amount_received: number;
    amount_pending: number;
    status: DeliveryEntryStatus;
  },
): Promise<void> {
  const { error } = await supabase
    .from("delivery_platform_entries")
    .update(input)
    .eq("id", id);
  if (error) throw error;
}

export async function deleteDeliveryPlatformEntry(id: string): Promise<void> {
  const { error } = await supabase.from("delivery_platform_entries").delete().eq("id", id);
  if (error) throw error;
}
