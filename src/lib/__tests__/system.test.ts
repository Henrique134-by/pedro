import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { allocateShiftCosts, computeFuelMetrics, computeTrueProfitMetrics } from "../deliveryMetrics";
import { buildAnalyticsCsv, computeFinancialAnalytics, escapeCsvCell } from "../analytics";
import { projectWorkSchedule } from "../employmentAndVehicles";
import { computeDebtPlanningSummary, computeGoalProgress } from "../financialPlanning";

describe("Sistema Meu Capital — Suíte Integrada (Fase 7)", () => {
  it("calcula Lucro Verdadeiro e rateia custos compartilhados sem duplicidade", () => {
    const shift = {
      id: "s1",
      shift_date: "2026-12-10",
      total_km: 100,
      shared_fuel_cost: 40,
      shared_fixed_cost: 20,
      cost_allocation_method: "proportional_km" as const,
    };
    const entries = [
      {
        id: "e1",
        shift_id: "s1",
        platform: "ifood" as const,
        worked_hours: 4,
        deliveries_count: 10,
        km_driven: 60,
        base_earnings: 100,
        bonus_incentives: 20,
        tips: 10,
        amount_received: 130,
        amount_pending: 0,
        status: "received" as const,
      },
      {
        id: "e2",
        shift_id: "s1",
        platform: "99" as const,
        worked_hours: 3,
        deliveries_count: 8,
        km_driven: 40,
        base_earnings: 80,
        bonus_incentives: 0,
        tips: 5,
        amount_received: 85,
        amount_pending: 0,
        status: "received" as const,
      },
    ];

    const allocated = allocateShiftCosts(shift, entries);
    const totalAllocated = allocated.reduce((s, r) => s + r.operatingCosts, 0);
    assert.equal(totalAllocated, 60); // exatamente fuel(40) + fixed(20), zero duplicidade!

    const profit = computeTrueProfitMetrics([shift], entries);
    assert.equal(profit.totals.grossRevenue, 215);
    assert.equal(profit.totals.operatingCosts, 60);
    assert.equal(profit.totals.operatingProfit, 155);
  });

  it("retorna null no consumo de combustível quando não há histórico suficiente", () => {
    const metrics = computeFuelMetrics([
      {
        id: "f1",
        fueled_at: "2026-12-01",
        liters: 8,
        price_per_liter: 6,
        total_amount: 48,
        odometer_km: 12000,
        full_tank: true,
      },
    ]);
    assert.equal(metrics.avgKmPerLiter, null);
    assert.equal(metrics.costPerKm, null);
  });

  it("não distorce receitas/despesas com aportes em metas nem gera indicadores sem base", () => {
    const result = computeFinancialAnalytics({
      months: ["2026-11", "2026-12"],
      scope: "consolidated",
      todayIso: "2026-12-20",
      accountsBalanceReais: 5000,
      transactions: [
        {
          id: "t1",
          scope: "personal",
          type: "income",
          description: "Freelance",
          amount: 2000,
          category_id: "c1",
          due_date: "2026-12-05",
          paid_date: "2026-12-05",
          status: "paid",
        },
        {
          id: "t2",
          scope: "personal",
          type: "expense",
          description: "Mercado",
          amount: 800,
          category_id: "c2",
          due_date: "2026-12-10",
          paid_date: "2026-12-10",
          status: "paid",
        },
        {
          id: "t3",
          scope: "personal",
          type: "expense",
          description: "Conta vencida",
          amount: 150,
          category_id: "c2",
          due_date: "2026-12-01",
          paid_date: null,
          status: "expected",
        },
      ],
      categories: [
        { id: "c1", name: "Renda extra" },
        { id: "c2", name: "Alimentação" },
      ],
      shifts: [],
      platformEntries: [],
      payrollEntries: [],
      vehicleCosts: [],
      goals: [
        {
          id: "g1",
          name: "Reserva",
          target_amount: 5000,
          current_amount: 1000,
          target_date: "2026-12-10",
          status: "in_progress",
        },
      ],
      goalEntries: [
        {
          goal_id: "g1",
          entry_type: "deposit",
          amount: 500,
          contribution_date: "2026-12-15",
        },
      ],
      debts: [
        {
          id: "d1",
          original_amount: 1000,
          remaining_balance: 400,
          status: "active",
        },
      ],
      debtPayments: [],
    });

    // Aporte de 500 NÃO entra como despesa!
    assert.equal(result.totals.income, 2000);
    assert.equal(result.totals.expenses, 800);
    assert.equal(result.totals.goalDeposits, 500);
    assert.equal(result.totals.netProfit, 1200);
    assert.equal(result.totals.freeBalance, 700);
    assert.equal(result.indicators.savingsRate, 60);
    assert.equal(result.indicators.incomeCommitmentRate, 40);
    assert.equal(result.indicators.deliveryProfitMargin, null);
    assert.equal(result.indicators.netWorth, 5600); // 5000 + 1000 - 400
    assert.ok(result.alerts.some((a) => a.id === "overdue-bills"));
    assert.ok(result.alerts.some((a) => a.id === "overdue-goals"));
  });

  it("projeta escalas, dívidas e metas com exatidão", () => {
    const sch = projectWorkSchedule({
      scheduleType: "12x36",
      referenceDate: "2026-12-01",
      year: 2026,
      month: 12,
    });
    assert.equal(sch.workDaysCount, 16);

    const goal = computeGoalProgress({
      targetAmount: 3000,
      currentAmount: 1500,
      monthlyTarget: 500,
      todayIso: "2026-12-01",
    });
    assert.equal(goal.monthsRemaining, 3);

    const debt = computeDebtPlanningSummary({
      originalAmount: 1000,
      installmentAmount: 250,
      totalInstallments: 4,
      firstDueDate: "2026-10-10",
      status: "active",
      payments: [{ amount: 250 }, { amount: 250 }],
    });
    assert.equal(debt.remainingBalance, 500);
    assert.equal(debt.progressPercent, 50);
  });

  it("escapa células CSV contra formula injection e inclui BOM UTF-8", () => {
    assert.equal(escapeCsvCell("=CMD|'/C calc'!A0"), `"'=CMD|'/C calc'!A0"`);
    assert.equal(escapeCsvCell(`Texto "aspas"`), `"Texto ""aspas"""`);
    const csv = buildAnalyticsCsv(
      computeFinancialAnalytics({
        months: ["2026-12"],
        scope: "consolidated",
        todayIso: "2026-12-20",
        accountsBalanceReais: 0,
        transactions: [],
        categories: [],
        shifts: [],
        platformEntries: [],
        payrollEntries: [],
        vehicleCosts: [],
        goals: [],
        goalEntries: [],
        debts: [],
        debtPayments: [],
      }),
    );
    assert.ok(csv.startsWith("\uFEFF"));
  });

  it("Fase 9: múltiplas jornadas no mesmo dia sem duplicidade e sem divisão por zero", () => {
    const shifts = [
      {
        id: "d1",
        shift_date: "2026-12-12",
        total_km: 0,
        shared_fuel_cost: 25,
        shared_fixed_cost: 15,
        cost_allocation_method: "proportional_km" as const,
      },
      {
        id: "d2",
        shift_date: "2026-12-12",
        total_km: 50,
        shared_fuel_cost: 30,
        shared_fixed_cost: 10,
        cost_allocation_method: "equal_split" as const,
      },
    ];
    const entries = [
      {
        id: "de1",
        shift_id: "d1",
        platform: "ifood" as const,
        worked_hours: 0,
        deliveries_count: 3,
        km_driven: 0,
        base_earnings: 60,
        bonus_incentives: 0,
        tips: 0,
        amount_received: 60,
        amount_pending: 0,
        status: "received" as const,
      },
      {
        id: "de2",
        shift_id: "d1",
        platform: "99" as const,
        worked_hours: 0,
        deliveries_count: 2,
        km_driven: 0,
        base_earnings: 40,
        bonus_incentives: 0,
        tips: 0,
        amount_received: 40,
        amount_pending: 0,
        status: "received" as const,
      },
      {
        id: "de3",
        shift_id: "d2",
        platform: "ifood" as const,
        worked_hours: 2,
        deliveries_count: 5,
        km_driven: 25,
        base_earnings: 90,
        bonus_incentives: 10,
        tips: 5,
        amount_received: 105,
        amount_pending: 0,
        status: "received" as const,
      },
      {
        id: "de4",
        shift_id: "d2",
        platform: "99" as const,
        worked_hours: 2,
        deliveries_count: 4,
        km_driven: 25,
        base_earnings: 70,
        bonus_incentives: 0,
        tips: 5,
        amount_received: 75,
        amount_pending: 0,
        status: "received" as const,
      },
    ];

    const profit = computeTrueProfitMetrics(shifts, entries);
    assert.equal(profit.totals.operatingCosts, 80); // (25+15) + (30+10), zero duplicidade!
    assert.equal(profit.totals.grossRevenue, 280);
    assert.equal(profit.totals.operatingProfit, 200);
    assert.equal(profit.byShiftId["d1"]?.[0]?.profitPerHour, null); // sem divisão por zero
    assert.equal(profit.byShiftId["d1"]?.[0]?.profitPerKm, null);
  });

  it("Fase 9: Relatórios inclui custos pagos de veículos em scopeSplit e fecha com totals", () => {
    const result = computeFinancialAnalytics({
      months: ["2026-12"],
      scope: "consolidated",
      todayIso: "2026-12-20",
      accountsBalanceReais: 1000,
      transactions: [
        {
          id: "t1",
          scope: "personal",
          type: "expense",
          description: "Aluguel casa",
          amount: 1200,
          category_id: null,
          due_date: "2026-12-05",
          paid_date: "2026-12-05",
          status: "paid",
        },
      ],
      categories: [],
      shifts: [],
      platformEntries: [],
      payrollEntries: [
        { reference_month: "2026-12", entry_type: "salary", amount: 3000, status: "received" },
        { reference_month: "2026-12", entry_type: "advance", amount: 500, status: "deducted" },
        { reference_month: "2026-12", entry_type: "discount", amount: 200, status: "deducted" },
      ],
      vehicleCosts: [
        {
          cost_type: "variable",
          amount: 180,
          due_date: "2026-12-10",
          paid_date: "2026-12-10",
          status: "paid",
          created_at: "2026-12-10T12:00:00Z",
        },
      ],
      goals: [],
      goalEntries: [],
      debts: [],
      debtPayments: [],
    });

    assert.equal(
      result.scopeSplit.personalExpenses + result.scopeSplit.professionalExpenses,
      result.totals.expenses + result.totals.operatingCosts,
    );
    assert.equal(result.scopeSplit.professionalExpenses, 180);
    assert.equal(result.totals.income, 3000);
    assert.equal(result.totals.expenses, 1900); // 1200 + 500(advance) + 200(discount)
    assert.equal(result.totals.operatingCosts, 180);
    assert.equal(result.totals.netProfit, 920);
  });
});
