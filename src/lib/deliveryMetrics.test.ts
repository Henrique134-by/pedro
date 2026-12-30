import test from "node:test";
import assert from "node:assert/strict";
import {
  computeFuelMetrics,
  estimateShiftFuelCost,
  compareFuelPeriods,
  allocateShiftCosts,
  computeTrueProfitMetrics,
} from "./deliveryMetrics";

test("computeFuelMetrics returns null rates with fewer than 2 valid entries", () => {
  const empty = computeFuelMetrics([]);
  assert.equal(empty.avgKmPerLiter, null);
  assert.equal(empty.costPerKm, null);

  const single = computeFuelMetrics([
    { id: "1", fueled_at: "2026-12-01", liters: 10, price_per_liter: 6, total_amount: 60, odometer_km: 1000, full_tank: true },
  ]);
  assert.equal(single.avgKmPerLiter, null);
  assert.equal(single.costPerKm, null);
  assert.equal(single.totalLiters, 10);
  assert.equal(single.totalSpent, 60);
});

test("computeFuelMetrics ignores non-increasing odometer readings", () => {
  const res = computeFuelMetrics([
    { id: "1", fueled_at: "2026-12-01", liters: 10, price_per_liter: 6, total_amount: 60, odometer_km: 1000, full_tank: true },
    { id: "2", fueled_at: "2026-12-05", liters: 8, price_per_liter: 6, total_amount: 48, odometer_km: 950, full_tank: true },
  ]);
  assert.equal(res.avgKmPerLiter, null);
  assert.equal(res.costPerKm, null);
});

test("computeFuelMetrics accumulates partial fills until next full tank", () => {
  const res = computeFuelMetrics([
    { id: "1", fueled_at: "2026-12-01", liters: 10, price_per_liter: 6, total_amount: 60, odometer_km: 1000, full_tank: true },
    { id: "2", fueled_at: "2026-12-03", liters: 5, price_per_liter: 6, total_amount: 30, odometer_km: 1150, full_tank: false },
    { id: "3", fueled_at: "2026-12-06", liters: 5, price_per_liter: 6, total_amount: 30, odometer_km: 1350, full_tank: true },
  ]);
  // Distance = 350 km, liters used = 10 L, spent = R$ 60
  assert.equal(res.totalKmCovered, 350);
  assert.equal(res.avgKmPerLiter, 35);
  assert.equal(res.costPerKm, 0.171);
  assert.equal(res.segments.length, 1);
});

test("estimateShiftFuelCost returns null without real costPerKm", () => {
  assert.equal(estimateShiftFuelCost(100, null), null);
  assert.equal(estimateShiftFuelCost(0, 0.2), null);
  assert.equal(estimateShiftFuelCost(120, 0.25), 30);
});

test("compareFuelPeriods computes deltas only when both periods have data", () => {
  const entries = [
    { id: "1", fueled_at: "2026-11-01", liters: 10, price_per_liter: 6, total_amount: 60, odometer_km: 1000, full_tank: true },
    { id: "2", fueled_at: "2026-11-10", liters: 10, price_per_liter: 6, total_amount: 60, odometer_km: 1300, full_tank: true },
    { id: "3", fueled_at: "2026-12-01", liters: 10, price_per_liter: 6.5, total_amount: 65, odometer_km: 1600, full_tank: true },
    { id: "4", fueled_at: "2026-12-10", liters: 10, price_per_liter: 6.5, total_amount: 65, odometer_km: 1950, full_tank: true },
  ];
  const cmp = compareFuelPeriods(entries, "2026-12", "2026-11");
  assert.equal(cmp.previous.avgKmPerLiter, 30);
  assert.equal(cmp.current.avgKmPerLiter, 35);
  assert.equal(cmp.kmPerLiterDelta, 5);
  assert.equal(cmp.spentDelta, 10);
});

test("allocateShiftCosts prevents duplication and conserves exact cents", () => {
  const shift = {
    id: "s1",
    shift_date: "2026-12-10",
    total_km: 100,
    shared_fuel_cost: 100,
    shared_fixed_cost: 50,
    cost_allocation_method: "equal_split" as const,
  };
  const entries = [
    { id: "a", shift_id: "s1", platform: "ifood" as const, worked_hours: 4, deliveries_count: 10, km_driven: 40, base_earnings: 100, bonus_incentives: 20, tips: 10, amount_received: 130, amount_pending: 0, status: "received" as const },
    { id: "b", shift_id: "s1", platform: "99" as const, worked_hours: 3, deliveries_count: 8, km_driven: 30, base_earnings: 80, bonus_incentives: 10, tips: 5, amount_received: 50, amount_pending: 45, status: "partial" as const },
    { id: "c", shift_id: "s1", platform: "other" as const, worked_hours: 3, deliveries_count: 5, km_driven: 30, base_earnings: 60, bonus_incentives: 0, tips: 0, amount_received: 0, amount_pending: 60, status: "pending" as const },
  ];
  const allocated = allocateShiftCosts(shift, entries);
  const fuelSum = Math.round(allocated.reduce((s, x) => s + x.allocatedFuelCost, 0) * 100);
  const fixedSum = Math.round(allocated.reduce((s, x) => s + x.allocatedFixedCost, 0) * 100);
  assert.equal(fuelSum, 10000);
  assert.equal(fixedSum, 5000);
});

test("allocateShiftCosts supports proportional_km and proportional_hours", () => {
  const kmShift = {
    id: "s2",
    shift_date: "2026-12-11",
    total_km: 100,
    shared_fuel_cost: 40,
    shared_fixed_cost: 20,
    cost_allocation_method: "proportional_km" as const,
  };
  const entries = [
    { id: "1", shift_id: "s2", platform: "ifood" as const, worked_hours: 2, deliveries_count: 10, km_driven: 75, base_earnings: 150, bonus_incentives: 0, tips: 0, amount_received: 150, amount_pending: 0, status: "received" as const },
    { id: "2", shift_id: "s2", platform: "99" as const, worked_hours: 6, deliveries_count: 5, km_driven: 25, base_earnings: 70, bonus_incentives: 0, tips: 0, amount_received: 70, amount_pending: 0, status: "received" as const },
  ];
  const byKm = allocateShiftCosts(kmShift, entries);
  assert.equal(byKm[0]?.allocatedFuelCost, 30);
  assert.equal(byKm[1]?.allocatedFuelCost, 10);

  const byHours = allocateShiftCosts({ ...kmShift, cost_allocation_method: "proportional_hours" }, entries);
  assert.equal(byHours[0]?.allocatedFuelCost, 10);
  assert.equal(byHours[1]?.allocatedFuelCost, 30);
});

test("computeTrueProfitMetrics computes gross, operating costs, profit, per-hour, per-km, and platform split", () => {
  const shifts = [
    { id: "s1", shift_date: "2026-12-10", total_km: 100, shared_fuel_cost: 20, shared_fixed_cost: 30, cost_allocation_method: "proportional_km" as const },
  ];
  const entries = [
    { id: "1", shift_id: "s1", platform: "ifood" as const, worked_hours: 4, deliveries_count: 12, km_driven: 60, base_earnings: 120, bonus_incentives: 20, tips: 10, amount_received: 150, amount_pending: 0, status: "received" as const },
    { id: "2", shift_id: "s1", platform: "99" as const, worked_hours: 4, deliveries_count: 8, km_driven: 40, base_earnings: 80, bonus_incentives: 10, tips: 0, amount_received: 40, amount_pending: 50, status: "partial" as const },
  ];
  const result = computeTrueProfitMetrics(shifts, entries);
  assert.equal(result.totals.grossRevenue, 240);
  assert.equal(result.totals.receivedAmount, 190);
  assert.equal(result.totals.pendingAmount, 50);
  assert.equal(result.totals.operatingCosts, 50);
  assert.equal(result.totals.operatingProfit, 190);
  assert.equal(result.totals.profitPerHour, 23.75);
  assert.equal(result.totals.profitPerKm, 1.9);
  assert.equal(result.byPlatform.ifood.operatingCosts, 30);
  assert.equal(result.byPlatform["99"].operatingCosts, 20);
  assert.equal(result.daily.length, 1);
  assert.equal(result.monthly.length, 1);
});
