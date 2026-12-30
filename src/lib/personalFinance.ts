/**
 * Motor puro de cálculos da Fase 4:
 * - Escala 12x36 (usando aritmética UTC para evitar desvios de fuso/horário de verão)
 * - Saldos reais por conta (Espécie vs. Banco vs. Total)
 * - Comprometido vs. Disponível (receitas/despesas previstas, realizadas e atrasadas)
 * - Dívidas e parcelamentos (pago, restante, progresso %, próximo vencimento)
 * - Planejamento mensal (previsto vs. realizado incluindo aportes reais em metas)
 * - Visão consolidada (Pessoal | Profissional | Consolidado) sem dupla contagem
 *
 * Todos os valores monetários de entrada/saída neste módulo estão em REAIS (number),
 * exceto onde explicitamente nomeado `...Centavos`.
 */

export type ShiftType = "night" | "day";
export type FinanceScope = "personal" | "professional";
export type TransactionType = "income" | "expense";
export type TransactionStatus = "expected" | "paid" | "overdue";
export type EmploymentEntryType =
  | "salary"
  | "advance"
  | "night_bonus"
  | "overtime"
  | "benefit"
  | "discount"
  | "other";
export type EmploymentEntryStatus = "expected" | "received" | "deducted";
export type DebtStatus = "active" | "paid_off";

export type ShiftDay = {
  date: string; // YYYY-MM-DD
  dayOfMonth: number;
  weekday: number; // 0 = domingo .. 6 = sábado
  isWorkDay: boolean;
  shiftType: ShiftType;
};

export type ShiftScheduleSummary = {
  year: number;
  month: number; // 1..12
  days: ShiftDay[];
  workDaysCount: number;
  offDaysCount: number;
};

const MS_PER_DAY = 86_400_000;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function parseIsoDateUtc(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ts = Date.UTC(year, month - 1, day);
  const check = new Date(ts);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ts;
}

function formatUtcDate(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/**
 * Gera a escala 12x36 de um mês (1..12) a partir de uma data de referência de plantão.
 * Em 12x36, trabalha-se quando a diferença em dias inteiros UTC desde `shiftStartDate` é par.
 */
export function getShiftScheduleForMonth(
  shiftStartDate: string,
  year: number,
  month: number,
  shiftType: ShiftType = "day",
): ShiftScheduleSummary {
  const refTs = parseIsoDateUtc(shiftStartDate);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days: ShiftDay[] = [];
  let workDaysCount = 0;
  let offDaysCount = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const ts = Date.UTC(year, month - 1, day);
    const weekday = new Date(ts).getUTCDay();
    let isWorkDay = false;
    if (refTs !== null) {
      const diffDays = Math.round((ts - refTs) / MS_PER_DAY);
      isWorkDay = Math.abs(diffDays % 2) === 0;
    }
    if (isWorkDay) workDaysCount += 1;
    else offDaysCount += 1;
    days.push({
      date: formatUtcDate(ts),
      dayOfMonth: day,
      weekday,
      isWorkDay,
      shiftType,
    });
  }

  return { year, month, days, workDaysCount, offDaysCount };
}

export type AccountForBalance = {
  id: string;
  name: string;
  type: "checking" | "wallet" | "savings" | "cash";
  current_balance: number; // integer centavos (Phase 2)
};

export type AccountBalanceSummary = {
  byAccount: Array<{
    id: string;
    name: string;
    type: AccountForBalance["type"];
    balanceReais: number;
  }>;
  cashBalance: number;
  bankBalance: number;
  totalBalance: number;
};

/**
 * Converte saldos da tabela `accounts` (armazenados em centavos na Fase 2)
 * para reais, separando Espécie (`cash`) e Banco (`checking`, `savings`, `wallet`).
 */
export function computeAccountBalances(accounts: AccountForBalance[]): AccountBalanceSummary {
  let cashBalance = 0;
  let bankBalance = 0;
  const byAccount = accounts.map((acc) => {
    const balanceReais = round2((Number(acc.current_balance) || 0) / 100);
    if (acc.type === "cash") cashBalance += balanceReais;
    else bankBalance += balanceReais;
    return { id: acc.id, name: acc.name, type: acc.type, balanceReais };
  });

  cashBalance = round2(cashBalance);
  bankBalance = round2(bankBalance);

  return {
    byAccount,
    cashBalance,
    bankBalance,
    totalBalance: round2(cashBalance + bankBalance),
  };
}

export type TransactionForMetrics = {
  id: string;
  scope: FinanceScope;
  type: TransactionType;
  amount: number;
  due_date: string;
  paid_date?: string | null;
  status: TransactionStatus;
};

export type EmploymentEntryForMetrics = {
  entry_type: EmploymentEntryType;
  amount: number;
  status: EmploymentEntryStatus;
};

export type CommittedVsAvailableSummary = {
  expectedIncome: number;
  receivedIncome: number;
  pendingIncome: number;
  expectedExpenses: number;
  paidExpenses: number;
  pendingExpenses: number;
  overdueExpenses: number;
  overdueCount: number;
  committedAmount: number;
  realizedNet: number;
  availableAmount: number;
};

export function isTransactionOverdue(
  tx: Pick<TransactionForMetrics, "status" | "due_date">,
  todayIso: string,
): boolean {
  if (tx.status === "paid") return false;
  if (tx.status === "overdue") return true;
  return tx.due_date.slice(0, 10) < todayIso.slice(0, 10);
}

/**
 * Calcula receitas/despesas previstas vs. realizadas, atrasos, comprometido e disponível.
 * - `employmentEntries` (quando fornecidos) entram como receitas/descontos formais sem duplicar `transactions`.
 * - Transferências entre contas e aportes em metas NÃO entram aqui.
 */
export function computeCommittedVsAvailable(input: {
  transactions: TransactionForMetrics[];
  employmentEntries?: EmploymentEntryForMetrics[];
  todayIso: string;
}): CommittedVsAvailableSummary {
  const { transactions, employmentEntries = [], todayIso } = input;

  let expectedIncome = 0;
  let receivedIncome = 0;
  let expectedExpenses = 0;
  let paidExpenses = 0;
  let pendingExpenses = 0;
  let overdueExpenses = 0;
  let overdueCount = 0;

  for (const tx of transactions) {
    const amount = Number(tx.amount) || 0;
    if (tx.type === "income") {
      expectedIncome += amount;
      if (tx.status === "paid") receivedIncome += amount;
    } else {
      expectedExpenses += amount;
      if (tx.status === "paid") {
        paidExpenses += amount;
      } else {
        pendingExpenses += amount;
        if (isTransactionOverdue(tx, todayIso)) {
          overdueExpenses += amount;
          overdueCount += 1;
        }
      }
    }
  }

  for (const entry of employmentEntries) {
    const amount = Number(entry.amount) || 0;
    if (entry.entry_type === "discount" || entry.entry_type === "advance") {
      expectedExpenses += amount;
      if (entry.status === "deducted" || entry.status === "received") {
        paidExpenses += amount;
      } else {
        pendingExpenses += amount;
      }
    } else {
      expectedIncome += amount;
      if (entry.status === "received") {
        receivedIncome += amount;
      }
    }
  }

  expectedIncome = round2(expectedIncome);
  receivedIncome = round2(receivedIncome);
  expectedExpenses = round2(expectedExpenses);
  paidExpenses = round2(paidExpenses);
  pendingExpenses = round2(pendingExpenses);
  overdueExpenses = round2(overdueExpenses);

  const pendingIncome = round2(Math.max(0, expectedIncome - receivedIncome));
  const committedAmount = pendingExpenses;
  const realizedNet = round2(receivedIncome - paidExpenses);
  const availableAmount = round2(receivedIncome - paidExpenses - committedAmount);

  return {
    expectedIncome,
    receivedIncome,
    pendingIncome,
    expectedExpenses,
    paidExpenses,
    pendingExpenses,
    overdueExpenses,
    overdueCount,
    committedAmount,
    realizedNet,
    availableAmount,
  };
}

export type DebtForMetrics = {
  id: string;
  original_amount: number;
  remaining_balance: number;
  total_installments: number;
  installment_amount: number;
  first_due_date: string;
  status: DebtStatus;
};

export type DebtPaymentForMetrics = {
  debt_id: string;
  installment_number: number | null;
  amount: number;
  payment_date: string;
};

export type DebtMetrics = {
  totalPaid: number;
  remainingBalance: number;
  progressPercent: number;
  paidCount: number;
  nextDueDate: string | null;
  isPaidOff: boolean;
};

function addMonthsClamped(isoDate: string, monthsToAdd: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const targetMonthIndex = month + monthsToAdd;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDay);
  return formatUtcDate(Date.UTC(targetYear, targetMonth, clampedDay));
}

export function computeDebtMetrics(
  debt: DebtForMetrics,
  payments: DebtPaymentForMetrics[],
): DebtMetrics {
  const relevant = payments.filter((p) => p.debt_id === debt.id);
  const totalPaid = round2(relevant.reduce((sum, p) => sum + (Number(p.amount) || 0), 0));
  const original = Math.max(0, Number(debt.original_amount) || 0);
  const remainingBalance = round2(Math.max(0, original - totalPaid));
  const isPaidOff = remainingBalance <= 0 || debt.status === "paid_off";
  const progressPercent =
    original > 0 ? Math.min(100, Math.round((totalPaid / original) * 1000) / 10) : 0;

  let nextDueDate: string | null = null;
  if (!isPaidOff) {
    const paidInstallments = new Set(
      relevant
        .map((p) => p.installment_number)
        .filter((n): n is number => typeof n === "number" && n >= 1),
    );
    let nextInstallment = Math.min(debt.total_installments, relevant.length + 1);
    if (paidInstallments.size > 0) {
      for (let i = 1; i <= debt.total_installments; i++) {
        if (!paidInstallments.has(i)) {
          nextInstallment = i;
          break;
        }
      }
    }
    nextDueDate = addMonthsClamped(debt.first_due_date, Math.max(0, nextInstallment - 1));
  }

  return {
    totalPaid,
    remainingBalance,
    progressPercent,
    paidCount: relevant.length,
    nextDueDate,
    isPaidOff,
  };
}

export type MonthlyPlanInput = {
  expected_income: number;
  expected_expenses: number;
  planned_savings: number;
  planned_goals: number;
} | null;

export type MonthlyPlanComparison = {
  hasPlan: boolean;
  plannedIncome: number;
  realIncome: number;
  incomeVariance: number;
  plannedExpenses: number;
  realExpenses: number;
  expensesRemaining: number;
  plannedSavings: number;
  plannedGoals: number;
  realGoalContributions: number;
  goalsRemaining: number;
  realNetAfterGoals: number;
  plannedFreeBalance: number;
};

/**
 * Compara planejamento mensal (`monthly_plans`) com o realizado:
 * - receitas reais
 * - despesas reais
 * - aportes reais em metas (`goal_contributions` já convertidos para reais)
 * Obs.: aportes em metas ficam separados de despesas comuns.
 */
export function computeMonthlyPlanComparison(input: {
  plan: MonthlyPlanInput;
  realIncome: number;
  realExpenses: number;
  realGoalContributions: number;
}): MonthlyPlanComparison {
  const { plan, realIncome, realExpenses, realGoalContributions } = input;
  const plannedIncome = round2(plan?.expected_income ?? 0);
  const plannedExpenses = round2(plan?.expected_expenses ?? 0);
  const plannedSavings = round2(plan?.planned_savings ?? 0);
  const plannedGoals = round2(plan?.planned_goals ?? 0);
  const rIncome = round2(realIncome);
  const rExpenses = round2(realExpenses);
  const rGoals = round2(realGoalContributions);

  return {
    hasPlan: plan !== null,
    plannedIncome,
    realIncome: rIncome,
    incomeVariance: round2(rIncome - plannedIncome),
    plannedExpenses,
    realExpenses: rExpenses,
    expensesRemaining: round2(plannedExpenses - rExpenses),
    plannedSavings,
    plannedGoals,
    realGoalContributions: rGoals,
    goalsRemaining: round2(Math.max(0, plannedGoals - rGoals)),
    realNetAfterGoals: round2(rIncome - rExpenses - rGoals),
    plannedFreeBalance: round2(plannedIncome - plannedExpenses - plannedSavings - plannedGoals),
  };
}

export type DomainFinancialSnapshot = {
  income: number;
  expenses: number;
  net: number;
};

export type ConsolidatedView = {
  personal: DomainFinancialSnapshot;
  professional: DomainFinancialSnapshot;
  consolidated: DomainFinancialSnapshot;
  goalContributions: number;
  netAfterGoals: number;
};

/**
 * Consolida financeiro pessoal e profissional sem duplicar valores.
 * Transferências entre contas não entram em nenhum dos dois lados.
 * Aportes em metas são exibidos à parte (não são despesas).
 */
export function computeConsolidatedView(input: {
  personalIncome: number;
  personalExpenses: number;
  professionalIncome: number;
  professionalExpenses: number;
  goalContributionsReais?: number;
}): ConsolidatedView {
  const pInc = round2(input.personalIncome);
  const pExp = round2(input.personalExpenses);
  const proInc = round2(input.professionalIncome);
  const proExp = round2(input.professionalExpenses);
  const goals = round2(input.goalContributionsReais ?? 0);

  const totalIncome = round2(pInc + proInc);
  const totalExpenses = round2(pExp + proExp);
  const totalNet = round2(totalIncome - totalExpenses);

  return {
    personal: {
      income: pInc,
      expenses: pExp,
      net: round2(pInc - pExp),
    },
    professional: {
      income: proInc,
      expenses: proExp,
      net: round2(proInc - proExp),
    },
    consolidated: {
      income: totalIncome,
      expenses: totalExpenses,
      net: totalNet,
    },
    goalContributions: goals,
    netAfterGoals: round2(totalNet - goals),
  };
}
