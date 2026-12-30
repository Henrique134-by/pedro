import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeBudgetComparison,
  computeDebtPlanningSummary,
  computeGoalProgress,
  estimateEmergencyReserve,
  simulateScenarios,
} from "./financialPlanning";

describe("computeGoalProgress", () => {
  it("computes remaining amount, percent, and estimated completion month", () => {
    const res = computeGoalProgress({
      targetAmount: 10000,
      currentAmount: 2500,
      monthlyTarget: 500,
      todayIso: "2026-12-15",
    });
    assert.equal(res.remainingAmount, 7500);
    assert.equal(res.progressPercent, 25);
    assert.equal(res.isCompleted, false);
    assert.equal(res.monthsRemaining, 15);
    assert.equal(res.estimatedCompletionMonth, "2028-03");
  });

  it("marks goal completed when current reaches or exceeds target", () => {
    const res = computeGoalProgress({
      targetAmount: 1000,
      currentAmount: 1200,
      monthlyTarget: 100,
      todayIso: "2026-12-15",
    });
    assert.equal(res.isCompleted, true);
    assert.equal(res.progressPercent, 100);
    assert.equal(res.remainingAmount, 0);
    assert.equal(res.monthsRemaining, 0);
  });
});

describe("estimateEmergencyReserve", () => {
  it("calculates target based on average monthly expense times months", () => {
    assert.equal(
      estimateEmergencyReserve({ averageMonthlyExpense: 2500, coverageMonths: 6 }),
      15000,
    );
  });

  it("returns null without real expenses", () => {
    assert.equal(estimateEmergencyReserve({ averageMonthlyExpense: 0, coverageMonths: 6 }), null);
  });
});

describe("computeBudgetComparison", () => {
  it("compares planned vs actual keeping goals and debt payments separate from expenses", () => {
    const res = computeBudgetComparison({
      plan: {
        expected_income: 5000,
        expected_expenses: 2500,
        expected_debt_payments: 500,
        planned_savings: 400,
        planned_goals: 600,
      },
      realIncome: 5200,
      realExpenses: 2200,
      realDebtPayments: 500,
      realGoalDeposits: 400,
    });
    assert.equal(res.incomeDelta, 200);
    assert.equal(res.expensesAvailable, 300);
    assert.equal(res.debtPaymentsRemaining, 0);
    assert.equal(res.goalsRemaining, 200);
    assert.equal(res.plannedBalance, 1000);
    assert.equal(res.realBalanceAfterGoalsAndDebts, 2100);
  });
});

describe("computeDebtPlanningSummary", () => {
  it("calculates paid total, remaining balance and estimated payoff", () => {
    const res = computeDebtPlanningSummary({
      originalAmount: 1200,
      installmentAmount: 300,
      totalInstallments: 4,
      firstDueDate: "2026-11-10",
      status: "active",
      payments: [{ amount: 300 }, { amount: 300 }],
    });
    assert.equal(res.totalPaid, 600);
    assert.equal(res.remainingBalance, 600);
    assert.equal(res.progressPercent, 50);
    assert.equal(res.isPaidOff, false);
    assert.equal(res.estimatedPayoffDate, "2027-02-10");
  });
});

describe("simulateScenarios", () => {
  it("projects current, optimistic and conservative balances across horizon", () => {
    const sim = simulateScenarios({
      initialBalance: 1000,
      baseMonthlySaving: 500,
      monthlyIncomeDelta: 200,
      monthlyExpenseDelta: 100,
      monthsHorizon: 12,
      annualYieldRate: 10,
    });
    assert.equal(sim.points.length, 13);
    assert.equal(sim.totalContributedCurrent, 7200);
    assert.ok(sim.finalCurrent > 8200);
    assert.ok(sim.finalOptimistic > sim.finalCurrent);
    assert.ok(sim.finalConservative < sim.finalCurrent);
  });
});
