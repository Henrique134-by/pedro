export type CostAllocationMethod = "proportional_km" | "proportional_hours" | "equal_split";
export type DeliveryPlatform = "ifood" | "99" | "other";
export type DeliveryEntryStatus = "received" | "partial" | "pending";

export type FuelEntryMetricInput = {
  id: string;
  fueled_at: string;
  liters: number;
  price_per_liter: number;
  total_amount: number;
  odometer_km: number;
  full_tank: boolean;
};

export type FuelSegment = {
  entryId: string;
  fromEntryId: string;
  fueledAt: string;
  distanceKm: number;
  litersUsed: number;
  totalAmount: number;
  kmPerLiter: number;
  costPerKm: number;
};

export type FuelMetricsResult = {
  avgKmPerLiter: number | null;
  costPerKm: number | null;
  totalLiters: number;
  totalSpent: number;
  totalKmCovered: number;
  segments: FuelSegment[];
  segmentByEntryId: Record<string, FuelSegment>;
};

export type DeliveryShiftMetricInput = {
  id: string;
  shift_date: string;
  total_km: number;
  shared_fuel_cost: number;
  shared_fixed_cost: number;
  cost_allocation_method: CostAllocationMethod;
};

export type DeliveryPlatformEntryMetricInput = {
  id: string;
  shift_id: string;
  platform: DeliveryPlatform;
  worked_hours: number;
  deliveries_count: number;
  km_driven: number;
  base_earnings: number;
  bonus_incentives: number;
  tips: number;
  amount_received: number;
  amount_pending: number;
  status: DeliveryEntryStatus;
};

export type AllocatedPlatformEntry = {
  entry: DeliveryPlatformEntryMetricInput;
  shiftId: string;
  shiftDate: string;
  shareRatio: number;
  allocatedFuelCost: number;
  allocatedFixedCost: number;
  operatingCosts: number;
  grossRevenue: number;
  receivedAmount: number;
  pendingAmount: number;
  operatingProfit: number;
  profitPerHour: number | null;
  profitPerKm: number | null;
};

export type AggregatedMetrics = {
  grossRevenue: number;
  receivedAmount: number;
  pendingAmount: number;
  allocatedFuelCost: number;
  allocatedFixedCost: number;
  operatingCosts: number;
  operatingProfit: number;
  workedHours: number;
  kmDriven: number;
  deliveriesCount: number;
  profitPerHour: number | null;
  profitPerKm: number | null;
  entriesCount: number;
};

export type DailyConsolidation = AggregatedMetrics & {
  date: string;
  shiftsCount: number;
};

export type MonthlyConsolidation = AggregatedMetrics & {
  month: string;
  shiftsCount: number;
};

export type TrueProfitResult = {
  totals: AggregatedMetrics;
  allocatedEntries: AllocatedPlatformEntry[];
  byShiftId: Record<string, AllocatedPlatformEntry[]>;
  byPlatform: Record<DeliveryPlatform, AggregatedMetrics>;
  daily: DailyConsolidation[];
  monthly: MonthlyConsolidation[];
};

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundCents(value: number): number {
  return Math.round(value * 100);
}

/**
 * Distributes `totalAmount` across `weights` in exact cents so the sum of
 * returned shares always equals `round2(totalAmount)` (anti-duplication).
 */
function distributeAmountExact(totalAmount: number, weights: number[]): number[] {
  const count = weights.length;
  if (count === 0) return [];
  const totalCents = Math.max(0, roundCents(totalAmount));
  if (totalCents === 0) return weights.map(() => 0);

  const weightSum = weights.reduce((acc, w) => acc + (w > 0 ? w : 0), 0);
  const safeWeights = weightSum > 0 ? weights.map((w) => (w > 0 ? w : 0)) : weights.map(() => 1);
  const safeSum = safeWeights.reduce((acc, w) => acc + w, 0);

  const exact = safeWeights.map((w) => (totalCents * w) / safeSum);
  const floored = exact.map((val) => Math.floor(val));
  let remainder = totalCents - floored.reduce((acc, v) => acc + v, 0);

  const order = exact
    .map((val, idx) => ({ idx, frac: val - Math.floor(val) }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < remainder; i++) {
    const target = order[i % order.length];
    if (target) floored[target.idx] = (floored[target.idx] ?? 0) + 1;
  }

  return floored.map((cents) => cents / 100);
}

/**
 * Calculates real average fuel consumption (km/L) and cost per km from
 * consecutive fuel entries with strictly increasing odometer readings.
 * Accumulates partial fills until the next full tank so km/L stays accurate.
 * Returns null for avgKmPerLiter and costPerKm when fewer than 2 valid entries exist.
 */
export function computeFuelMetrics(entries: FuelEntryMetricInput[]): FuelMetricsResult {
  const totalLiters = entries.reduce((sum, e) => sum + (e.liters > 0 ? e.liters : 0), 0);
  const totalSpent = round2(
    entries.reduce((sum, e) => sum + (e.total_amount > 0 ? e.total_amount : 0), 0),
  );

  const sorted = [...entries]
    .filter((e) => e.liters > 0 && e.total_amount > 0 && e.odometer_km > 0)
    .sort((a, b) => {
      const dateCmp = a.fueled_at.localeCompare(b.fueled_at);
      if (dateCmp !== 0) return dateCmp;
      return a.odometer_km - b.odometer_km;
    });

  if (sorted.length < 2) {
    return {
      avgKmPerLiter: null,
      costPerKm: null,
      totalLiters: round2(totalLiters),
      totalSpent,
      totalKmCovered: 0,
      segments: [],
      segmentByEntryId: {},
    };
  }

  const segments: FuelSegment[] = [];
  const segmentByEntryId: Record<string, FuelSegment> = {};

  let anchor: FuelEntryMetricInput | null = null;
  let pendingLiters = 0;
  let pendingAmount = 0;

  for (const entry of sorted) {
    if (!anchor) {
      if (entry.full_tank) {
        anchor = entry;
        pendingLiters = 0;
        pendingAmount = 0;
      }
      continue;
    }

    const distance = entry.odometer_km - anchor.odometer_km;
    if (distance <= 0) {
      // Ignore non-increasing odometer entries without corrupting history.
      continue;
    }

    pendingLiters += entry.liters;
    pendingAmount += entry.total_amount;

    if (entry.full_tank) {
      const segment: FuelSegment = {
        entryId: entry.id,
        fromEntryId: anchor.id,
        fueledAt: entry.fueled_at,
        distanceKm: round2(distance),
        litersUsed: Math.round(pendingLiters * 1000) / 1000,
        totalAmount: round2(pendingAmount),
        kmPerLiter: round2(distance / pendingLiters),
        costPerKm: Math.round((pendingAmount / distance) * 1000) / 1000,
      };
      segments.push(segment);
      segmentByEntryId[entry.id] = segment;
      anchor = entry;
      pendingLiters = 0;
      pendingAmount = 0;
    }
  }

  // Fallback: if no full-tank pair formed a segment, check consecutive increasing pairs.
  if (segments.length === 0) {
    const anyFullTank = sorted.some((e) => e.full_tank);
    if (!anyFullTank) {
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1]!;
        const curr = sorted[i]!;
        const distance = curr.odometer_km - prev.odometer_km;
        if (distance <= 0) continue;
        const segment: FuelSegment = {
          entryId: curr.id,
          fromEntryId: prev.id,
          fueledAt: curr.fueled_at,
          distanceKm: round2(distance),
          litersUsed: curr.liters,
          totalAmount: round2(curr.total_amount),
          kmPerLiter: round2(distance / curr.liters),
          costPerKm: Math.round((curr.total_amount / distance) * 1000) / 1000,
        };
        segments.push(segment);
        segmentByEntryId[curr.id] = segment;
      }
    }
  }

  const totalKmCovered = segments.reduce((sum, s) => sum + s.distanceKm, 0);
  const coveredLiters = segments.reduce((sum, s) => sum + s.litersUsed, 0);
  const coveredAmount = segments.reduce((sum, s) => sum + s.totalAmount, 0);

  if (totalKmCovered <= 0 || coveredLiters <= 0) {
    return {
      avgKmPerLiter: null,
      costPerKm: null,
      totalLiters: round2(totalLiters),
      totalSpent,
      totalKmCovered: 0,
      segments,
      segmentByEntryId,
    };
  }

  return {
    avgKmPerLiter: round2(totalKmCovered / coveredLiters),
    costPerKm: Math.round((coveredAmount / totalKmCovered) * 1000) / 1000,
    totalLiters: round2(totalLiters),
    totalSpent,
    totalKmCovered: round2(totalKmCovered),
    segments,
    segmentByEntryId,
  };
}

/**
 * Estimates fuel cost for a shift using real calculated costPerKm.
 * Returns null if there is no real fuel consumption history yet.
 */
export function estimateShiftFuelCost(kmDriven: number, costPerKm: number | null): number | null {
  if (costPerKm === null || !Number.isFinite(costPerKm) || costPerKm <= 0) return null;
  if (!Number.isFinite(kmDriven) || kmDriven <= 0) return null;
  return round2(kmDriven * costPerKm);
}

/**
 * Compares fuel metrics between two YYYY-MM periods using real records only.
 */
export function compareFuelPeriods(
  entries: FuelEntryMetricInput[],
  currentMonth: string,
  previousMonth: string,
) {
  const currentEntries = entries.filter((e) => e.fueled_at.slice(0, 7) === currentMonth);
  const previousEntries = entries.filter((e) => e.fueled_at.slice(0, 7) === previousMonth);
  const current = computeFuelMetrics(currentEntries);
  const previous = computeFuelMetrics(previousEntries);

  const kmPerLiterDelta =
    current.avgKmPerLiter !== null && previous.avgKmPerLiter !== null
      ? round2(current.avgKmPerLiter - previous.avgKmPerLiter)
      : null;
  const costPerKmDelta =
    current.costPerKm !== null && previous.costPerKm !== null
      ? Math.round((current.costPerKm - previous.costPerKm) * 1000) / 1000
      : null;
  const spentDelta =
    currentEntries.length > 0 && previousEntries.length > 0
      ? round2(current.totalSpent - previous.totalSpent)
      : null;

  return { current, previous, kmPerLiterDelta, costPerKmDelta, spentDelta };
}

/**
 * Allocates shared fuel and fixed costs across all platform entries in a shift
 * without duplicating costs. Sum of allocated costs always equals the shift totals.
 */
export function allocateShiftCosts(
  shift: DeliveryShiftMetricInput,
  entries: DeliveryPlatformEntryMetricInput[],
): AllocatedPlatformEntry[] {
  if (entries.length === 0) return [];

  let weights: number[];
  if (shift.cost_allocation_method === "proportional_km") {
    weights = entries.map((e) => e.km_driven);
  } else if (shift.cost_allocation_method === "proportional_hours") {
    weights = entries.map((e) => e.worked_hours);
  } else {
    weights = entries.map(() => 1);
  }

  const totalWeight = weights.reduce((acc, w) => acc + (w > 0 ? w : 0), 0);
  const effectiveWeights = totalWeight > 0 ? weights.map((w) => (w > 0 ? w : 0)) : entries.map(() => 1);
  const effectiveSum = effectiveWeights.reduce((acc, w) => acc + w, 0);

  const fuelShares = distributeAmountExact(shift.shared_fuel_cost, effectiveWeights);
  const fixedShares = distributeAmountExact(shift.shared_fixed_cost, effectiveWeights);

  return entries.map((entry, idx) => {
    const allocatedFuelCost = fuelShares[idx] ?? 0;
    const allocatedFixedCost = fixedShares[idx] ?? 0;
    const operatingCosts = round2(allocatedFuelCost + allocatedFixedCost);
    const grossRevenue = round2(entry.base_earnings + entry.bonus_incentives + entry.tips);
    const receivedAmount = round2(entry.amount_received);
    const pendingAmount = round2(entry.amount_pending);
    const operatingProfit = round2(grossRevenue - operatingCosts);

    return {
      entry,
      shiftId: shift.id,
      shiftDate: shift.shift_date,
      shareRatio: effectiveSum > 0 ? effectiveWeights[idx]! / effectiveSum : 0,
      allocatedFuelCost,
      allocatedFixedCost,
      operatingCosts,
      grossRevenue,
      receivedAmount,
      pendingAmount,
      operatingProfit,
      profitPerHour: entry.worked_hours > 0 ? round2(operatingProfit / entry.worked_hours) : null,
      profitPerKm: entry.km_driven > 0 ? round2(operatingProfit / entry.km_driven) : null,
    };
  });
}

function emptyAggregated(): AggregatedMetrics {
  return {
    grossRevenue: 0,
    receivedAmount: 0,
    pendingAmount: 0,
    allocatedFuelCost: 0,
    allocatedFixedCost: 0,
    operatingCosts: 0,
    operatingProfit: 0,
    workedHours: 0,
    kmDriven: 0,
    deliveriesCount: 0,
    profitPerHour: null,
    profitPerKm: null,
    entriesCount: 0,
  };
}

function addEntryToAggregate(target: AggregatedMetrics, item: AllocatedPlatformEntry) {
  target.grossRevenue = round2(target.grossRevenue + item.grossRevenue);
  target.receivedAmount = round2(target.receivedAmount + item.receivedAmount);
  target.pendingAmount = round2(target.pendingAmount + item.pendingAmount);
  target.allocatedFuelCost = round2(target.allocatedFuelCost + item.allocatedFuelCost);
  target.allocatedFixedCost = round2(target.allocatedFixedCost + item.allocatedFixedCost);
  target.operatingCosts = round2(target.operatingCosts + item.operatingCosts);
  target.operatingProfit = round2(target.operatingProfit + item.operatingProfit);
  target.workedHours = round2(target.workedHours + item.entry.worked_hours);
  target.kmDriven = round2(target.kmDriven + item.entry.km_driven);
  target.deliveriesCount += item.entry.deliveries_count;
  target.entriesCount += 1;
}

function finalizeAggregate(target: AggregatedMetrics): AggregatedMetrics {
  return {
    ...target,
    profitPerHour: target.workedHours > 0 ? round2(target.operatingProfit / target.workedHours) : null,
    profitPerKm: target.kmDriven > 0 ? round2(target.operatingProfit / target.kmDriven) : null,
  };
}

/**
 * Computes full True Profit consolidation across shifts and platform entries,
 * including daily, monthly, and platform (iFood vs. 99 vs. other) breakdowns.
 */
export function computeTrueProfitMetrics(
  shifts: DeliveryShiftMetricInput[],
  entries: DeliveryPlatformEntryMetricInput[],
): TrueProfitResult {
  const entriesByShift = new Map<string, DeliveryPlatformEntryMetricInput[]>();
  for (const entry of entries) {
    const list = entriesByShift.get(entry.shift_id) ?? [];
    list.push(entry);
    entriesByShift.set(entry.shift_id, list);
  }

  const totals = emptyAggregated();
  const byPlatformRaw: Record<DeliveryPlatform, AggregatedMetrics> = {
    ifood: emptyAggregated(),
    "99": emptyAggregated(),
    other: emptyAggregated(),
  };
  const dailyMap = new Map<string, DailyConsolidation>();
  const monthlyMap = new Map<string, MonthlyConsolidation>();
  const byShiftId: Record<string, AllocatedPlatformEntry[]> = {};
  const allocatedEntries: AllocatedPlatformEntry[] = [];

  for (const shift of shifts) {
    const shiftEntries = entriesByShift.get(shift.id) ?? [];
    const allocated = allocateShiftCosts(shift, shiftEntries);
    byShiftId[shift.id] = allocated;

    const dateKey = shift.shift_date;
    const monthKey = shift.shift_date.slice(0, 7);

    const dayAgg = dailyMap.get(dateKey) ?? { ...emptyAggregated(), date: dateKey, shiftsCount: 0 };
    dayAgg.shiftsCount += 1;
    dailyMap.set(dateKey, dayAgg);

    const monthAgg =
      monthlyMap.get(monthKey) ?? { ...emptyAggregated(), month: monthKey, shiftsCount: 0 };
    monthAgg.shiftsCount += 1;
    monthlyMap.set(monthKey, monthAgg);

    if (allocated.length === 0) {
      // Shift with no platform entries still records its real costs so profit stays honest.
      const unallocatedFuel = round2(shift.shared_fuel_cost);
      const unallocatedFixed = round2(shift.shared_fixed_cost);
      const unallocatedCosts = round2(unallocatedFuel + unallocatedFixed);
      if (unallocatedCosts > 0) {
        totals.allocatedFuelCost = round2(totals.allocatedFuelCost + unallocatedFuel);
        totals.allocatedFixedCost = round2(totals.allocatedFixedCost + unallocatedFixed);
        totals.operatingCosts = round2(totals.operatingCosts + unallocatedCosts);
        totals.operatingProfit = round2(totals.operatingProfit - unallocatedCosts);
        dayAgg.allocatedFuelCost = round2(dayAgg.allocatedFuelCost + unallocatedFuel);
        dayAgg.allocatedFixedCost = round2(dayAgg.allocatedFixedCost + unallocatedFixed);
        dayAgg.operatingCosts = round2(dayAgg.operatingCosts + unallocatedCosts);
        dayAgg.operatingProfit = round2(dayAgg.operatingProfit - unallocatedCosts);
        monthAgg.allocatedFuelCost = round2(monthAgg.allocatedFuelCost + unallocatedFuel);
        monthAgg.allocatedFixedCost = round2(monthAgg.allocatedFixedCost + unallocatedFixed);
        monthAgg.operatingCosts = round2(monthAgg.operatingCosts + unallocatedCosts);
        monthAgg.operatingProfit = round2(monthAgg.operatingProfit - unallocatedCosts);
      }
      totals.kmDriven = round2(totals.kmDriven + shift.total_km);
      dayAgg.kmDriven = round2(dayAgg.kmDriven + shift.total_km);
      monthAgg.kmDriven = round2(monthAgg.kmDriven + shift.total_km);
      continue;
    }

    for (const item of allocated) {
      allocatedEntries.push(item);
      addEntryToAggregate(totals, item);
      addEntryToAggregate(byPlatformRaw[item.entry.platform], item);
      addEntryToAggregate(dayAgg, item);
      addEntryToAggregate(monthAgg, item);
    }
  }

  return {
    totals: finalizeAggregate(totals),
    allocatedEntries,
    byShiftId,
    byPlatform: {
      ifood: finalizeAggregate(byPlatformRaw.ifood),
      "99": finalizeAggregate(byPlatformRaw["99"]),
      other: finalizeAggregate(byPlatformRaw.other),
    },
    daily: [...dailyMap.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((d) => ({ ...finalizeAggregate(d), date: d.date, shiftsCount: d.shiftsCount })),
    monthly: [...monthlyMap.values()]
      .sort((a, b) => b.month.localeCompare(a.month))
      .map((m) => ({ ...finalizeAggregate(m), month: m.month, shiftsCount: m.shiftsCount })),
  };
}
