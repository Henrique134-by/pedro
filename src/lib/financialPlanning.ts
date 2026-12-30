/**
 * Motor puro de cálculos da Fase 6:
 * - Progresso de metas, retiradas e previsão de conclusão
 * - Calculadora de reserva de emergência (despesa média real × meses de cobertura)
 * - Planejamento mensal e anual (planejado vs. realizado)
 * - Controle de dívidas (pago, saldo devedor, progresso e quitação estimada)
 * - Simulador de cenários mês a mês (atual vs. otimista vs. conservador)
 */

export type FinancialGoalType =
  | "savings"
  | "emergency_reserve"
  | "purchase"
  | "life_project"
  | "investment"
  | "other";
export type FinancialGoalPriority = "low" | "medium" | "high";
export type FinancialGoalStatus = "in_progress" | "paused" | "completed";
export type GoalEntryType = "deposit" | "withdrawal";
export type BudgetPeriodType = "monthly" | "annual";
export type DebtStatus = "active" | "paid_off";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function addMonthsClamped(isoDate: string, monthsToAdd: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const targetIdx = month + monthsToAdd;
  const targetYear = year + Math.floor(targetIdx / 12);
  const targetMonth = ((targetIdx % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

// ============ METAS E RESERVAS ============

export type GoalProgressResult = {
  currentAmount: number;
  targetAmount: number;
  remainingAmount: number;
  progressPercent: number;
  isCompleted: boolean;
  monthsRemaining: number | null;
  estimatedCompletionMonth: string | null; // YYYY-MM
};

export function computeGoalProgress(input: {
  targetAmount: number;
  currentAmount: number;
  monthlyTarget: number;
  todayIso: string;
}): GoalProgressResult {
  const target = Math.max(0, Number(input.targetAmount) || 0);
  const current = Math.max(0, Number(input.currentAmount) || 0);
  const monthly = Math.max(0, Number(input.monthlyTarget) || 0);
  const remaining = round2(Math.max(0, target - current));
  const isCompleted = target > 0 && current >= target;
  const progressPercent =
    target > 0 ? Math.min(100, Math.round((current / target) * 1000) / 10) : 0;

  let monthsRemaining: number | null = null;
  let estimatedCompletionMonth: string | null = null;

  if (isCompleted) {
    monthsRemaining = 0;
  } else if (monthly > 0 && remaining > 0) {
    monthsRemaining = Math.ceil(remaining / monthly);
    estimatedCompletionMonth = addMonthsClamped(input.todayIso, monthsRemaining).slice(0, 7);
  }

  return {
    currentAmount: round2(current),
    targetAmount: round2(target),
    remainingAmount: remaining,
    progressPercent,
    isCompleted,
    monthsRemaining,
    estimatedCompletionMonth,
  };
}

/**
 * Estima a reserva de emergência multiplicando a despesa média mensal real pelos meses de cobertura.
 * Retorna `null` se não houver despesa média positiva (nunca inventa valores).
 */
export function estimateEmergencyReserve(input: {
  averageMonthlyExpense: number;
  coverageMonths: number;
}): number | null {
  const avg = Number(input.averageMonthlyExpense) || 0;
  const months = Number(input.coverageMonths) || 0;
  if (avg <= 0 || months <= 0) return null;
  return round2(avg * months);
}

// ============ PLANEJAMENTO MENSAL E ANUAL ============

export type BudgetPlanComparison = {
  hasPlan: boolean;
  plannedIncome: number;
  realIncome: number;
  incomeDelta: number;
  plannedExpenses: number;
  realExpenses: number;
  expensesAvailable: number;
  plannedDebtPayments: number;
  realDebtPayments: number;
  debtPaymentsRemaining: number;
  plannedSavings: number;
  plannedGoals: number;
  realGoalDeposits: number;
  goalsRemaining: number;
  plannedBalance: number;
  realBalanceAfterGoalsAndDebts: number;
};

export function computeBudgetComparison(input: {
  plan: {
    expected_income: number;
    expected_expenses: number;
    expected_debt_payments: number;
    planned_savings: number;
    planned_goals: number;
  } | null;
  realIncome: number;
  realExpenses: number;
  realDebtPayments: number;
  realGoalDeposits: number; // líquido (depósitos - retiradas)
}): BudgetPlanComparison {
  const p = input.plan;
  const plannedIncome = round2(p?.expected_income ?? 0);
  const plannedExpenses = round2(p?.expected_expenses ?? 0);
  const plannedDebtPayments = round2(p?.expected_debt_payments ?? 0);
  const plannedSavings = round2(p?.planned_savings ?? 0);
  const plannedGoals = round2(p?.planned_goals ?? 0);

  const realIncome = round2(input.realIncome);
  const realExpenses = round2(input.realExpenses);
  const realDebtPayments = round2(input.realDebtPayments);
  const realGoalDeposits = round2(input.realGoalDeposits);

  return {
    hasPlan: p !== null,
    plannedIncome,
    realIncome,
    incomeDelta: round2(realIncome - plannedIncome),
    plannedExpenses,
    realExpenses,
    expensesAvailable: round2(plannedExpenses - realExpenses),
    plannedDebtPayments,
    realDebtPayments,
    debtPaymentsRemaining: round2(Math.max(0, plannedDebtPayments - realDebtPayments)),
    plannedSavings,
    plannedGoals,
    realGoalDeposits,
    goalsRemaining: round2(Math.max(0, plannedGoals - realGoalDeposits)),
    plannedBalance: round2(
      plannedIncome - plannedExpenses - plannedDebtPayments - plannedSavings - plannedGoals,
    ),
    realBalanceAfterGoalsAndDebts: round2(
      realIncome - realExpenses - realDebtPayments - realGoalDeposits,
    ),
  };
}

// ============ DÍVIDAS ============

export type DebtPlanningSummary = {
  totalPaid: number;
  remainingBalance: number;
  progressPercent: number;
  paidCount: number;
  isPaidOff: boolean;
  estimatedPayoffDate: string | null;
};

export function computeDebtPlanningSummary(input: {
  originalAmount: number;
  installmentAmount: number;
  totalInstallments: number;
  firstDueDate: string;
  status: DebtStatus;
  payments: Array<{ amount: number }>;
}): DebtPlanningSummary {
  const original = Math.max(0, Number(input.originalAmount) || 0);
  const totalPaid = round2(input.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0));
  const remaining = round2(Math.max(0, original - totalPaid));
  const isPaidOff = remaining <= 0 || input.status === "paid_off";
  const progressPercent =
    original > 0 ? Math.min(100, Math.round((totalPaid / original) * 1000) / 10) : 0;

  let estimatedPayoffDate: string | null = null;
  if (!isPaidOff) {
    const inst = Number(input.installmentAmount) || 0;
    const paidInstallments = input.payments.length;
    const remainingMonths =
      inst > 0
        ? Math.ceil(remaining / inst)
        : Math.max(1, input.totalInstallments - paidInstallments);
    estimatedPayoffDate = addMonthsClamped(
      input.firstDueDate,
      Math.max(0, paidInstallments + remainingMonths - 1),
    );
  }

  return {
    totalPaid,
    remainingBalance: remaining,
    progressPercent,
    paidCount: input.payments.length,
    isPaidOff,
    estimatedPayoffDate,
  };
}

// ============ SIMULADOR DE CENÁRIOS ============

export type ScenarioPoint = {
  monthIndex: number;
  label: string;
  current: number;
  optimistic: number;
  conservative: number;
};

export type ScenarioSimulationResult = {
  points: ScenarioPoint[];
  finalCurrent: number;
  finalOptimistic: number;
  finalConservative: number;
  totalContributedCurrent: number;
  totalYieldCurrent: number;
};

/**
 * Converte taxa anual nominal/efetiva (% a.a.) para taxa mensal composta.
 */
export function annualToMonthlyRate(annualYieldPercent: number): number {
  const r = Math.max(0, Number(annualYieldPercent) || 0) / 100;
  if (r === 0) return 0;
  return Math.pow(1 + r, 1 / 12) - 1;
}

/**
 * Projeta evolução patrimonial mês a mês comparando:
 * - Cenário Atual: aporte mensal = baseMonthlySaving + incomeDelta - expenseDelta
 * - Cenário Otimista: aporte mensal +20% (ou +R$ 0 se negativo) e rendimento +2 p.p. a.a.
 * - Cenário Conservador: aporte mensal -20% e rendimento -2 p.p. a.a. (mínimo 0%)
 */
export function simulateScenarios(input: {
  initialBalance: number;
  baseMonthlySaving: number;
  monthlyIncomeDelta: number;
  monthlyExpenseDelta: number;
  monthsHorizon: number;
  annualYieldRate: number;
}): ScenarioSimulationResult {
  const horizon = Math.max(1, Math.min(600, Math.round(Number(input.monthsHorizon) || 12)));
  const start = Math.max(0, Number(input.initialBalance) || 0);
  const currentMonthly =
    (Number(input.baseMonthlySaving) || 0) +
    (Number(input.monthlyIncomeDelta) || 0) -
    (Number(input.monthlyExpenseDelta) || 0);

  const optMonthly = currentMonthly >= 0 ? currentMonthly * 1.2 : currentMonthly * 0.8;
  const consMonthly = currentMonthly >= 0 ? currentMonthly * 0.8 : currentMonthly * 1.2;

  const rateCur = annualToMonthlyRate(input.annualYieldRate);
  const rateOpt = annualToMonthlyRate((Number(input.annualYieldRate) || 0) + 2);
  const rateCons = annualToMonthlyRate(Math.max(0, (Number(input.annualYieldRate) || 0) - 2));

  let balCur = start;
  let balOpt = start;
  let balCons = start;

  const points: ScenarioPoint[] = [
    {
      monthIndex: 0,
      label: "Hoje",
      current: round2(balCur),
      optimistic: round2(balOpt),
      conservative: round2(balCons),
    },
  ];

  for (let m = 1; m <= horizon; m++) {
    balCur = Math.max(0, balCur * (1 + rateCur) + currentMonthly);
    balOpt = Math.max(0, balOpt * (1 + rateOpt) + optMonthly);
    balCons = Math.max(0, balCons * (1 + rateCons) + consMonthly);

    points.push({
      monthIndex: m,
      label: `Mês ${m}`,
      current: round2(balCur),
      optimistic: round2(balOpt),
      conservative: round2(balCons),
    });
  }

  const totalContributedCurrent = round2(currentMonthly * horizon);
  const totalYieldCurrent = round2(balCur - start - totalContributedCurrent);

  return {
    points,
    finalCurrent: round2(balCur),
    finalOptimistic: round2(balOpt),
    finalConservative: round2(balCons),
    totalContributedCurrent,
    totalYieldCurrent,
  };
}
