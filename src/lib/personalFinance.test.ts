import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeAccountBalances,
  computeCommittedVsAvailable,
  computeConsolidatedView,
  computeDebtMetrics,
  computeMonthlyPlanComparison,
  getShiftScheduleForMonth,
} from "./personalFinance";

describe("getShiftScheduleForMonth (12x36)", () => {
  it("alternates work and off days cleanly using UTC dates", () => {
    const schedule = getShiftScheduleForMonth("2026-12-01", 2026, 12, "night");
    assert.equal(schedule.days.length, 31);
    assert.equal(schedule.days[0]?.isWorkDay, true);
    assert.equal(schedule.days[1]?.isWorkDay, false);
    assert.equal(schedule.days[2]?.isWorkDay, true);
    assert.equal(schedule.days[0]?.shiftType, "night");
    assert.equal(schedule.workDaysCount, 16);
    assert.equal(schedule.offDaysCount, 15);
  });

  it("handles month rollover from an earlier reference date", () => {
    // 2026-11-30 is day before 2026-12-01 => Dec 1 is off, Dec 2 is work
    const schedule = getShiftScheduleForMonth("2026-11-30", 2026, 12, "day");
    assert.equal(schedule.days[0]?.isWorkDay, false);
    assert.equal(schedule.days[1]?.isWorkDay, true);
    assert.equal(schedule.workDaysCount, 15);
    assert.equal(schedule.offDaysCount, 16);
  });
});

describe("computeAccountBalances", () => {
  it("converts Phase 2 centavos to reais and splits cash vs bank", () => {
    const result = computeAccountBalances([
      { id: "1", name: "Banco", type: "checking", current_balance: 150050 },
      { id: "2", name: "Reserva", type: "savings", current_balance: 200000 },
      { id: "3", name: "Carteira digital", type: "wallet", current_balance: 25000 },
      { id: "4", name: "Dinheiro", type: "cash", current_balance: 32075 },
    ]);
    assert.equal(result.bankBalance, 3750.5);
    assert.equal(result.cashBalance, 320.75);
    assert.equal(result.totalBalance, 4071.25);
  });
});

describe("computeCommittedVsAvailable", () => {
  it("separates expected, received, paid, overdue and committed amounts", () => {
    const result = computeCommittedVsAvailable({
      todayIso: "2026-12-15",
      transactions: [
        { id: "t1", scope: "personal", type: "income", amount: 1000, due_date: "2026-12-05", status: "paid" },
        { id: "t2", scope: "personal", type: "income", amount: 500, due_date: "2026-12-20", status: "expected" },
        { id: "t3", scope: "personal", type: "expense", amount: 300, due_date: "2026-12-01", status: "paid" },
        { id: "t4", scope: "personal", type: "expense", amount: 200, due_date: "2026-12-10", status: "expected" }, // overdue
        { id: "t5", scope: "personal", type: "expense", amount: 150, due_date: "2026-12-25", status: "expected" },
      ],
      employmentEntries: [
        { entry_type: "salary", amount: 2200, status: "received" },
        { entry_type: "discount", amount: 200, status: "deducted" },
      ],
    });
    assert.equal(result.expectedIncome, 3700);
    assert.equal(result.receivedIncome, 3200);
    assert.equal(result.pendingIncome, 500);
    assert.equal(result.expectedExpenses, 850);
    assert.equal(result.paidExpenses, 500);
    assert.equal(result.pendingExpenses, 350);
    assert.equal(result.overdueExpenses, 200);
    assert.equal(result.overdueCount, 1);
    assert.equal(result.realizedNet, 2700);
    assert.equal(result.availableAmount, 2350);
  });

  it("treats employment advance consistently as deduction alongside discounts", () => {
    const result = computeCommittedVsAvailable({
      todayIso: "2026-12-15",
      transactions: [],
      employmentEntries: [
        { entry_type: "salary", amount: 3000, status: "received" },
        { entry_type: "advance", amount: 500, status: "deducted" },
        { entry_type: "discount", amount: 200, status: "deducted" },
      ],
    });
    assert.equal(result.receivedIncome, 3000);
    assert.equal(result.paidExpenses, 700);
    assert.equal(result.realizedNet, 2300);
  });
});

describe("computeDebtMetrics", () => {
  it("computes remaining balance, progress and next due date", () => {
    const metrics = computeDebtMetrics(
      {
        id: "d1",
        original_amount: 1000,
        remaining_balance: 1000,
        total_installments: 4,
        installment_amount: 250,
        first_due_date: "2026-11-30",
        status: "active",
      },
      [
        { debt_id: "d1", installment_number: 1, amount: 250, payment_date: "2026-11-29" },
        { debt_id: "d1", installment_number: 2, amount: 250, payment_date: "2026-12-20" },
      ],
    );
    assert.equal(metrics.totalPaid, 500);
    assert.equal(metrics.remainingBalance, 500);
    assert.equal(metrics.progressPercent, 50);
    assert.equal(metrics.paidCount, 2);
    assert.equal(metrics.nextDueDate, "2027-01-30");
    assert.equal(metrics.isPaidOff, false);
  });

  it("marks debt as paid off when payments cover original amount", () => {
    const metrics = computeDebtMetrics(
      {
        id: "d2",
        original_amount: 300,
        remaining_balance: 300,
        total_installments: 1,
        installment_amount: 300,
        first_due_date: "2026-12-01",
        status: "active",
      },
      [{ debt_id: "d2", installment_number: 1, amount: 300, payment_date: "2026-12-01" }],
    );
    assert.equal(metrics.isPaidOff, true);
    assert.equal(metrics.remainingBalance, 0);
    assert.equal(metrics.progressPercent, 100);
    assert.equal(metrics.nextDueDate, null);
  });
});

describe("computeMonthlyPlanComparison & computeConsolidatedView", () => {
  it("compares plan vs actual keeping goal contributions separate from expenses", () => {
    const comp = computeMonthlyPlanComparison({
      plan: {
        expected_income: 5000,
        expected_expenses: 2800,
        planned_savings: 700,
        planned_goals: 500,
      },
      realIncome: 5200,
      realExpenses: 2500,
      realGoalContributions: 300,
    });
    assert.equal(comp.incomeVariance, 200);
    assert.equal(comp.expensesRemaining, 300);
    assert.equal(comp.goalsRemaining, 200);
    assert.equal(comp.realNetAfterGoals, 2400);
    assert.equal(comp.plannedFreeBalance, 1000);
  });

  it("consolidates personal and professional without double counting", () => {
    const view = computeConsolidatedView({
      personalIncome: 3000,
      personalExpenses: 1800,
      professionalIncome: 2200,
      professionalExpenses: 600,
      goalContributionsReais: 400,
    });
    assert.equal(view.personal.net, 1200);
    assert.equal(view.professional.net, 1600);
    assert.equal(view.consolidated.income, 5200);
    assert.equal(view.consolidated.expenses, 2400);
    assert.equal(view.consolidated.net, 2800);
    assert.equal(view.netAfterGoals, 2400);
  });
});
