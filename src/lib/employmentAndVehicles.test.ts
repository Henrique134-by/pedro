import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computePayrollSummary,
  computeVehicleCostSummary,
  projectWorkSchedule,
} from "./employmentAndVehicles";

describe("projectWorkSchedule", () => {
  it("projects 12x36 schedule accurately across month boundaries", () => {
    const res = projectWorkSchedule({
      scheduleType: "12x36",
      referenceDate: "2026-12-01",
      year: 2026,
      month: 12,
      shiftPeriod: "night",
    });
    assert.equal(res.days.length, 31);
    assert.equal(res.days[0]?.isWorkDay, true);
    assert.equal(res.days[1]?.isWorkDay, false);
    assert.equal(res.workDaysCount, 16);
    assert.equal(res.offDaysCount, 15);
    assert.equal(res.isCustom, false);
  });

  it("projects 5x2 schedule (5 work days, 2 off days)", () => {
    const res = projectWorkSchedule({
      scheduleType: "5x2",
      referenceDate: "2026-12-01",
      year: 2026,
      month: 12,
    });
    assert.deepEqual(
      res.days.slice(0, 7).map((d) => d.isWorkDay),
      [true, true, true, true, true, false, false],
    );
    assert.equal(res.days[7]?.isWorkDay, true);
  });

  it("projects 6x1 schedule (6 work days, 1 off day)", () => {
    const res = projectWorkSchedule({
      scheduleType: "6x1",
      referenceDate: "2026-12-01",
      year: 2026,
      month: 12,
    });
    assert.deepEqual(
      res.days.slice(0, 7).map((d) => d.isWorkDay),
      [true, true, true, true, true, true, false],
    );
    assert.equal(res.days[7]?.isWorkDay, true);
  });

  it("returns null work flags for custom schedules without inventing a pattern", () => {
    const res = projectWorkSchedule({
      scheduleType: "custom",
      referenceDate: "2026-12-01",
      year: 2026,
      month: 12,
    });
    assert.equal(res.isCustom, true);
    assert.equal(res.workDaysCount, 0);
    assert.equal(res.offDaysCount, 0);
    assert.equal(res.days[0]?.isWorkDay, null);
  });
});

describe("computePayrollSummary", () => {
  it("computes expected and received net payroll accurately", () => {
    const summary = computePayrollSummary([
      { entry_type: "salary", amount: 2500, status: "received" },
      { entry_type: "night_bonus", amount: 400, status: "received" },
      { entry_type: "overtime", amount: 200, status: "expected" },
      { entry_type: "benefit", amount: 300, status: "received" },
      { entry_type: "advance", amount: 600, status: "deducted" },
      { entry_type: "discount", amount: 250, status: "expected" },
    ]);
    assert.equal(summary.grossExpected, 3400);
    assert.equal(summary.grossReceived, 3200);
    assert.equal(summary.advancesExpected, 600);
    assert.equal(summary.advancesSettled, 600);
    assert.equal(summary.discountsExpected, 250);
    assert.equal(summary.discountsSettled, 0);
    assert.equal(summary.netExpected, 2550);
    assert.equal(summary.netReceived, 2600);
  });
});

describe("computeVehicleCostSummary", () => {
  it("splits fixed vs variable costs and computes real costPerKm only with odometer span", () => {
    const summary = computeVehicleCostSummary({
      referenceMonth: "2026-12",
      costs: [
        {
          cost_type: "fixed",
          category: "rental",
          amount: 800,
          odometer_km: 10000,
          due_date: "2026-12-05",
          paid_date: "2026-12-05",
          status: "paid",
          created_at: "2026-12-05T10:00:00Z",
        },
        {
          cost_type: "variable",
          category: "oil_change",
          amount: 100,
          odometer_km: 11000,
          due_date: "2026-12-15",
          paid_date: null,
          status: "pending",
          created_at: "2026-12-10T10:00:00Z",
        },
        {
          cost_type: "fixed",
          category: "insurance",
          amount: 300,
          odometer_km: 12000,
          due_date: "2026-11-10",
          paid_date: "2026-11-10",
          status: "paid",
          created_at: "2026-11-10T10:00:00Z",
        },
      ],
    });
    assert.equal(summary.accumulatedFixed, 1100);
    assert.equal(summary.accumulatedVariable, 100);
    assert.equal(summary.accumulatedTotal, 1200);
    assert.equal(summary.monthlyFixed, 800);
    assert.equal(summary.monthlyVariable, 100);
    assert.equal(summary.monthlyTotal, 900);
    assert.equal(summary.paidTotal, 1100);
    assert.equal(summary.pendingTotal, 100);
    assert.equal(summary.distanceKm, 2000);
    assert.equal(summary.costPerKm, 0.6);
  });

  it("returns null costPerKm when there is insufficient odometer range", () => {
    const summary = computeVehicleCostSummary({
      referenceMonth: "2026-12",
      costs: [
        {
          cost_type: "fixed",
          category: "rental",
          amount: 500,
          odometer_km: 5000,
          due_date: "2026-12-01",
          paid_date: "2026-12-01",
          status: "paid",
          created_at: "2026-12-01T10:00:00Z",
        },
      ],
    });
    assert.equal(summary.distanceKm, null);
    assert.equal(summary.costPerKm, null);
  });
});
