/**
 * Motor puro de Análise e Inteligência Financeira (Fase 7).
 *
 * Regras invioláveis:
 * - Transferências entre contas (`account_transfers`) NUNCA entram como receita ou despesa.
 * - Aportes em metas/reservas NUNCA entram como despesa comum.
 * - Custos operacionais compartilhados de entregas são rateados uma única vez via `computeTrueProfitMetrics`.
 * - Indicadores retornam `null` quando não há base real (nunca inventam valores).
 */

import {
  computeTrueProfitMetrics,
  type DeliveryPlatform,
  type DeliveryShiftMetricInput,
  type DeliveryPlatformEntryMetricInput,
} from "./deliveryMetrics";

export type ReportPeriodPreset = "month" | "last3" | "last6" | "last12" | "custom";
export type ReportScope = "consolidated" | "personal" | "professional";

export type AnalyticsTransaction = {
  id: string;
  scope: "personal" | "professional";
  type: "income" | "expense";
  description: string;
  amount: number;
  category_id: string | null;
  due_date: string;
  paid_date: string | null;
  status: "expected" | "paid" | "overdue";
};

export type AnalyticsCategory = {
  id: string;
  name: string;
};

export type AnalyticsGoal = {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date: string | null;
  status: "in_progress" | "paused" | "completed";
};

export type AnalyticsGoalEntry = {
  goal_id: string;
  entry_type: "deposit" | "withdrawal";
  amount: number; // reais
  contribution_date: string;
};

export type AnalyticsDebt = {
  id: string;
  original_amount: number;
  remaining_balance: number;
  status: "active" | "paid_off";
};

export type AnalyticsDebtPayment = {
  debt_id: string;
  amount: number;
  payment_date: string;
};

export type AnalyticsPayrollEntry = {
  reference_month: string;
  entry_type: string;
  amount: number;
  status: "expected" | "received" | "deducted";
};

export type AnalyticsVehicleCost = {
  cost_type: "fixed" | "variable";
  amount: number;
  due_date: string | null;
  paid_date: string | null;
  status: "pending" | "paid";
  created_at: string;
};

export type AnalyticsInput = {
  months: string[]; // ordenado YYYY-MM
  scope: ReportScope;
  todayIso: string;
  accountsBalanceReais: number;
  transactions: AnalyticsTransaction[];
  categories: AnalyticsCategory[];
  shifts: DeliveryShiftMetricInput[];
  platformEntries: DeliveryPlatformEntryMetricInput[];
  payrollEntries: AnalyticsPayrollEntry[];
  vehicleCosts: AnalyticsVehicleCost[];
  goals: AnalyticsGoal[];
  goalEntries: AnalyticsGoalEntry[];
  debts: AnalyticsDebt[];
  debtPayments: AnalyticsDebtPayment[];
};

export type MonthlyComparisonRow = {
  month: string;
  label: string;
  income: number;
  expenses: number;
  operatingCosts: number;
  netProfit: number;
  goalDeposits: number;
  freeBalance: number;
  incomeMoMPercent: number | null;
  expensesMoMPercent: number | null;
  netMoMPercent: number | null;
};

export type CategoryBreakdownRow = {
  categoryId: string;
  name: string;
  amount: number;
  percent: number;
};

export type NetWorthPoint = {
  month: string;
  label: string;
  accountsEstimate: number;
  goalsReserved: number;
  debtRemaining: number;
  netWorth: number;
};

export type ProfitabilityRow = {
  key: string;
  label: string;
  grossRevenue: number;
  operatingCosts: number;
  netProfit: number;
  workedHours: number;
  kmDriven: number;
  profitPerHour: number | null;
  profitPerKm: number | null;
  marginPercent: number | null;
};

export type IntelligenceAlert = {
  id: string;
  severity: "warning" | "info";
  title: string;
  description: string;
};

export type AnalyticsResult = {
  hasAnyData: boolean;
  monthlySeries: MonthlyComparisonRow[];
  totals: {
    income: number;
    expenses: number;
    operatingCosts: number;
    netProfit: number;
    goalDeposits: number;
    freeBalance: number;
    deliveryGross: number;
    deliveryProfit: number;
  };
  indicators: {
    savingsRate: number | null;
    incomeCommitmentRate: number | null;
    deliveryProfitMargin: number | null;
    availableBalance: number;
    committedBalance: number;
    netWorth: number;
    goalsReservedTotal: number;
    activeDebtTotal: number;
  };
  expensesByCategory: CategoryBreakdownRow[];
  scopeSplit: {
    personalIncome: number;
    personalExpenses: number;
    professionalIncome: number;
    professionalExpenses: number;
  };
  topExpenses: Array<{
    id: string;
    description: string;
    category: string;
    date: string;
    amount: number;
    scope: "personal" | "professional";
  }>;
  netWorthSeries: NetWorthPoint[];
  profitabilityBySource: ProfitabilityRow[];
  alerts: IntelligenceAlert[];
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function pctDelta(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

export function formatShortMonthLabel(monthIso: string): string {
  const [y, m] = monthIso.split("-").map(Number);
  const label = new Intl.DateTimeFormat("pt-BR", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, 15)));
  return label.replace(".", "");
}

export function buildMonthRange(startMonth: string, endMonth: string): string[] {
  const [sy, sm] = startMonth.split("-").map(Number);
  const [ey, em] = endMonth.split("-").map(Number);
  if (!sy || !sm || !ey || !em) return [endMonth];
  const result: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 36) {
    result.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return result.length > 0 ? result : [endMonth];
}

export function resolvePeriodMonths(input: {
  preset: ReportPeriodPreset;
  todayIso: string;
  customStartMonth?: string;
  customEndMonth?: string;
}): string[] {
  const currentMonth = input.todayIso.slice(0, 7);
  const [cy, cm] = currentMonth.split("-").map(Number);

  const shift = (delta: number) => {
    const d = new Date(Date.UTC(cy ?? 2026, (cm ?? 1) - 1 + delta, 1));
    return d.toISOString().slice(0, 7);
  };

  if (input.preset === "month") return [currentMonth];
  if (input.preset === "last3") return buildMonthRange(shift(-2), currentMonth);
  if (input.preset === "last6") return buildMonthRange(shift(-5), currentMonth);
  if (input.preset === "last12") return buildMonthRange(shift(-11), currentMonth);
  if (input.customStartMonth && input.customEndMonth) {
    return buildMonthRange(input.customStartMonth, input.customEndMonth);
  }
  return [currentMonth];
}

const PLATFORM_LABELS: Record<DeliveryPlatform, string> = {
  ifood: "Entregas · iFood",
  "99": "Entregas · 99",
  other: "Entregas · Outra",
};

function isPayrollDeduction(type: string): boolean {
  return type === "discount" || type === "advance";
}

function getVehicleCostMonth(c: AnalyticsVehicleCost): string {
  const ref = c.paid_date || c.due_date || c.created_at;
  return ref ? ref.slice(0, 7) : "";
}

export function computeFinancialAnalytics(input: AnalyticsInput): AnalyticsResult {
  const monthSet = new Set(input.months);
  const categoryMap = new Map(input.categories.map((c) => [c.id, c.name]));

  const includePersonal = input.scope === "consolidated" || input.scope === "personal";
  const includeProfessional = input.scope === "consolidated" || input.scope === "professional";

  const scopedTxs = input.transactions.filter((t) => {
    const m = (t.paid_date || t.due_date).slice(0, 7);
    if (!monthSet.has(m)) return false;
    if (input.scope === "consolidated") return true;
    return t.scope === input.scope;
  });

  // Escopo separado para comparativo Pessoal vs Profissional
  let personalIncome = 0;
  let personalExpenses = 0;
  let professionalIncome = 0;
  let professionalExpenses = 0;

  let committedBalance = 0;
  let overdueCount = 0;

  for (const tx of input.transactions) {
    const m = (tx.paid_date || tx.due_date).slice(0, 7);
    if (!monthSet.has(m)) continue;
    if (tx.status !== "paid" && tx.type === "expense") {
      if (input.scope === "consolidated" || tx.scope === input.scope) {
        committedBalance += tx.amount;
        if (tx.status === "overdue" || tx.due_date.slice(0, 10) < input.todayIso.slice(0, 10)) {
          overdueCount += 1;
        }
      }
    }
    if (tx.status !== "paid") continue;
    if (tx.scope === "personal") {
      if (tx.type === "income") personalIncome += tx.amount;
      else personalExpenses += tx.amount;
    } else {
      if (tx.type === "income") professionalIncome += tx.amount;
      else professionalExpenses += tx.amount;
    }
  }

  for (const emp of input.payrollEntries) {
    if (!monthSet.has(emp.reference_month)) continue;
    if (isPayrollDeduction(emp.entry_type)) {
      if (emp.status === "deducted" || emp.status === "received") {
        personalExpenses += emp.amount;
      }
    } else if (emp.status === "received") {
      personalIncome += emp.amount;
    }
  }

  const periodShifts = input.shifts.filter((s) => monthSet.has(s.shift_date.slice(0, 7)));
  const periodShiftIds = new Set(periodShifts.map((s) => s.id));
  const periodPlatformEntries = input.platformEntries.filter((e) => periodShiftIds.has(e.shift_id));
  const periodProfit = computeTrueProfitMetrics(periodShifts, periodPlatformEntries);

  const periodVehicleCosts = input.vehicleCosts.filter(
    (c) => monthSet.has(getVehicleCostMonth(c)) && c.status === "paid",
  );
  const periodVehicleCostsTotal = periodVehicleCosts.reduce((s, c) => s + c.amount, 0);

  professionalIncome += periodProfit.totals.grossRevenue;
  professionalExpenses += periodProfit.totals.operatingCosts + periodVehicleCostsTotal;

  // Construção da série mensal
  const monthlySeries: MonthlyComparisonRow[] = [];
  let prevRow: MonthlyComparisonRow | null = null;

  for (const month of input.months) {
    let mIncome = 0;
    let mExpenses = 0;
    let mOperatingCosts = 0;
    let mGoalDeposits = 0;

    if (includePersonal) {
      for (const tx of input.transactions) {
        if (tx.scope !== "personal" || tx.status !== "paid") continue;
        if ((tx.paid_date || tx.due_date).slice(0, 7) !== month) continue;
        if (tx.type === "income") mIncome += tx.amount;
        else mExpenses += tx.amount;
      }
      for (const emp of input.payrollEntries) {
        if (emp.reference_month !== month) continue;
        if (isPayrollDeduction(emp.entry_type)) {
          if (emp.status === "deducted" || emp.status === "received") mExpenses += emp.amount;
        } else if (emp.status === "received") {
          mIncome += emp.amount;
        }
      }
    }

    if (includeProfessional) {
      for (const tx of input.transactions) {
        if (tx.scope !== "professional" || tx.status !== "paid") continue;
        if ((tx.paid_date || tx.due_date).slice(0, 7) !== month) continue;
        if (tx.type === "income") mIncome += tx.amount;
        else mExpenses += tx.amount;
      }
      const mShifts = input.shifts.filter((s) => s.shift_date.slice(0, 7) === month);
      const mShiftIds = new Set(mShifts.map((s) => s.id));
      const mEntries = input.platformEntries.filter((e) => mShiftIds.has(e.shift_id));
      const mProfit = computeTrueProfitMetrics(mShifts, mEntries);
      mIncome += mProfit.totals.grossRevenue;
      mOperatingCosts += mProfit.totals.operatingCosts;

      const mVehCosts = input.vehicleCosts
        .filter((c) => getVehicleCostMonth(c) === month && c.status === "paid")
        .reduce((s, c) => s + c.amount, 0);
      mOperatingCosts += mVehCosts;
    }

    for (const g of input.goalEntries) {
      if (g.contribution_date.slice(0, 7) !== month) continue;
      mGoalDeposits += g.entry_type === "withdrawal" ? -g.amount : g.amount;
    }

    mIncome = round2(mIncome);
    mExpenses = round2(mExpenses);
    mOperatingCosts = round2(mOperatingCosts);
    mGoalDeposits = round2(mGoalDeposits);
    const totalOut = round2(mExpenses + mOperatingCosts);
    const netProfit = round2(mIncome - totalOut);
    const freeBalance = round2(netProfit - mGoalDeposits);

    const row: MonthlyComparisonRow = {
      month,
      label: formatShortMonthLabel(month),
      income: mIncome,
      expenses: mExpenses,
      operatingCosts: mOperatingCosts,
      netProfit,
      goalDeposits: mGoalDeposits,
      freeBalance,
      incomeMoMPercent: prevRow ? pctDelta(mIncome, prevRow.income) : null,
      expensesMoMPercent: prevRow ? pctDelta(totalOut, prevRow.expenses + prevRow.operatingCosts) : null,
      netMoMPercent: prevRow ? pctDelta(netProfit, prevRow.netProfit) : null,
    };

    monthlySeries.push(row);
    prevRow = row;
  }

  const totalIncome = round2(monthlySeries.reduce((s, r) => s + r.income, 0));
  const totalExpenses = round2(monthlySeries.reduce((s, r) => s + r.expenses, 0));
  const totalOperatingCosts = round2(monthlySeries.reduce((s, r) => s + r.operatingCosts, 0));
  const totalOutAll = round2(totalExpenses + totalOperatingCosts);
  const totalNet = round2(totalIncome - totalOutAll);
  const totalGoalDeposits = round2(monthlySeries.reduce((s, r) => s + r.goalDeposits, 0));
  const freeBalance = round2(totalNet - totalGoalDeposits);

  // Categorias de gasto
  const catTotals = new Map<string, { name: string; amount: number }>();
  for (const tx of scopedTxs) {
    if (tx.type !== "expense" || tx.status !== "paid") continue;
    const key = tx.category_id ?? "uncategorized";
    const name = tx.category_id ? categoryMap.get(tx.category_id) ?? "Sem categoria" : "Sem categoria";
    const prev = catTotals.get(key) ?? { name, amount: 0 };
    catTotals.set(key, { name, amount: round2(prev.amount + tx.amount) });
  }
  if (includeProfessional && periodProfit.totals.operatingCosts > 0) {
    catTotals.set("delivery_ops", {
      name: "Operação de entregas",
      amount: round2(periodProfit.totals.operatingCosts),
    });
  }
  if (includeProfessional && periodVehicleCostsTotal > 0) {
    catTotals.set("vehicle_ops", {
      name: "Custos de veículos",
      amount: round2(periodVehicleCostsTotal),
    });
  }

  const sumCat = Array.from(catTotals.values()).reduce((s, c) => s + c.amount, 0);
  const expensesByCategory: CategoryBreakdownRow[] = Array.from(catTotals.entries())
    .map(([categoryId, data]) => ({
      categoryId,
      name: data.name,
      amount: data.amount,
      percent: sumCat > 0 ? Math.round((data.amount / sumCat) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Maiores gastos individuais
  const topExpenses = scopedTxs
    .filter((t) => t.type === "expense" && t.status === "paid")
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6)
    .map((t) => ({
      id: t.id,
      description: t.description,
      category: t.category_id ? categoryMap.get(t.category_id) ?? "Sem categoria" : "Sem categoria",
      date: t.paid_date || t.due_date,
      amount: round2(t.amount),
      scope: t.scope,
    }));

  // Patrimônio líquido atual e evolução
  const goalsReservedTotal = round2(input.goals.reduce((s, g) => s + g.current_amount, 0));
  const activeDebtTotal = round2(
    input.debts.filter((d) => d.status !== "paid_off").reduce((s, d) => s + d.remaining_balance, 0),
  );
  const currentNetWorth = round2(input.accountsBalanceReais + goalsReservedTotal - activeDebtTotal);

  const netWorthSeries: NetWorthPoint[] = [];
  let runningNetWorth = currentNetWorth;
  let runningGoals = goalsReservedTotal;
  let runningDebt = activeDebtTotal;
  let runningAccounts = input.accountsBalanceReais;

  // Reconstrói de trás para frente com base nos fluxos reais realizados
  const reversed = [...monthlySeries].reverse();
  const pointsRev: NetWorthPoint[] = [];
  for (const row of reversed) {
    pointsRev.push({
      month: row.month,
      label: row.label,
      accountsEstimate: round2(runningAccounts),
      goalsReserved: round2(Math.max(0, runningGoals)),
      debtRemaining: round2(Math.max(0, runningDebt)),
      netWorth: round2(runningNetWorth),
    });
    const monthDebtPaid = input.debtPayments
      .filter((p) => p.payment_date.slice(0, 7) === row.month)
      .reduce((s, p) => s + p.amount, 0);
    runningGoals -= row.goalDeposits;
    runningDebt += monthDebtPaid;
    runningAccounts -= row.freeBalance;
    runningNetWorth = runningAccounts + runningGoals - runningDebt;
  }
  netWorthSeries.push(...pointsRev.reverse());

  // Rentabilidade por fonte de renda
  const profitabilityBySource: ProfitabilityRow[] = [];
  let empGross = 0;
  let empDiscounts = 0;
  for (const emp of input.payrollEntries) {
    if (!monthSet.has(emp.reference_month)) continue;
    if (isPayrollDeduction(emp.entry_type)) {
      if (emp.status === "deducted" || emp.status === "received") empDiscounts += emp.amount;
    } else if (emp.status === "received") {
      empGross += emp.amount;
    }
  }
  if (empGross > 0 || empDiscounts > 0) {
    const net = round2(empGross - empDiscounts);
    profitabilityBySource.push({
      key: "employment",
      label: "Emprego formal",
      grossRevenue: round2(empGross),
      operatingCosts: round2(empDiscounts),
      netProfit: net,
      workedHours: 0,
      kmDriven: 0,
      profitPerHour: null,
      profitPerKm: null,
      marginPercent: empGross > 0 ? Math.round((net / empGross) * 1000) / 10 : null,
    });
  }

  for (const platform of ["ifood", "99", "other"] as DeliveryPlatform[]) {
    const stats = periodProfit.byPlatform[platform];
    if (stats.entriesCount === 0 && stats.grossRevenue === 0) continue;
    profitabilityBySource.push({
      key: platform,
      label: PLATFORM_LABELS[platform],
      grossRevenue: stats.grossRevenue,
      operatingCosts: stats.operatingCosts,
      netProfit: stats.operatingProfit,
      workedHours: stats.workedHours,
      kmDriven: stats.kmDriven,
      profitPerHour: stats.profitPerHour,
      profitPerKm: stats.profitPerKm,
      marginPercent:
        stats.grossRevenue > 0
          ? Math.round((stats.operatingProfit / stats.grossRevenue) * 1000) / 10
          : null,
    });
  }

  // Indicadores financeiros
  const savingsRate =
    totalIncome > 0 ? Math.round(((totalIncome - totalOutAll) / totalIncome) * 1000) / 10 : null;
  const incomeCommitmentRate =
    totalIncome > 0 ? Math.round((totalOutAll / totalIncome) * 1000) / 10 : null;
  const deliveryProfitMargin =
    periodProfit.totals.grossRevenue > 0
      ? Math.round((periodProfit.totals.operatingProfit / periodProfit.totals.grossRevenue) * 1000) /
        10
      : null;

  committedBalance = round2(committedBalance);
  const availableBalance = round2(input.accountsBalanceReais - committedBalance);

  // Alertas automáticos (100% baseados em dados reais)
  const alerts: IntelligenceAlert[] = [];

  if (overdueCount > 0) {
    alerts.push({
      id: "overdue-bills",
      severity: "warning",
      title: `${overdueCount} conta(s) atrasada(s)`,
      description: "Há despesas vencidas e ainda não marcadas como pagas no período selecionado.",
    });
  }

  if (incomeCommitmentRate !== null && incomeCommitmentRate > 80) {
    alerts.push({
      id: "high-commitment",
      severity: "warning",
      title: `Comprometimento elevado (${incomeCommitmentRate}%)`,
      description: "Suas despesas e custos ultrapassaram 80% das receitas no período.",
    });
  }

  if (monthlySeries.length >= 3) {
    const latest = monthlySeries[monthlySeries.length - 1]!;
    const prior = monthlySeries.slice(0, -1);
    const avgPriorOut =
      prior.reduce((s, r) => s + r.expenses + r.operatingCosts, 0) / prior.length;
    const latestOut = latest.expenses + latest.operatingCosts;
    if (avgPriorOut > 0 && latestOut > avgPriorOut * 1.2) {
      const pct = Math.round(((latestOut - avgPriorOut) / avgPriorOut) * 100);
      alerts.push({
        id: "expense-spike",
        severity: "warning",
        title: `Gastos ${pct}% acima da média`,
        description: `O mês ${latest.label} ficou acima da média dos meses anteriores.`,
      });
    }
  }

  // Queda de rentabilidade entre os 2 últimos meses com entregas
  if (input.months.length >= 2) {
    const lastM = input.months[input.months.length - 1]!;
    const prevM = input.months[input.months.length - 2]!;
    const mProfit = (month: string) => {
      const sh = input.shifts.filter((s) => s.shift_date.slice(0, 7) === month);
      const ids = new Set(sh.map((s) => s.id));
      const en = input.platformEntries.filter((e) => ids.has(e.shift_id));
      return computeTrueProfitMetrics(sh, en).byPlatform;
    };
    const currP = mProfit(lastM);
    const prevP = mProfit(prevM);
    for (const p of ["ifood", "99"] as DeliveryPlatform[]) {
      const ch = currP[p].profitPerHour;
      const ph = prevP[p].profitPerHour;
      if (ch !== null && ph !== null && ph > 0 && ch < ph * 0.85) {
        const drop = Math.round(((ph - ch) / ph) * 100);
        alerts.push({
          id: `drop-${p}`,
          severity: "info",
          title: `Queda de ${drop}% no ganho/hora (${p === "ifood" ? "iFood" : "99"})`,
          description: `Rentabilidade caiu em ${formatShortMonthLabel(lastM)} frente ao mês anterior.`,
        });
      }
    }
  }

  const overdueGoals = input.goals.filter(
    (g) =>
      g.status === "in_progress" &&
      g.target_date !== null &&
      g.target_date.slice(0, 10) < input.todayIso.slice(0, 10) &&
      g.current_amount < g.target_amount,
  );
  if (overdueGoals.length > 0) {
    alerts.push({
      id: "overdue-goals",
      severity: "info",
      title: `${overdueGoals.length} meta(s) com prazo vencido`,
      description: overdueGoals.map((g) => g.name).slice(0, 3).join(", "),
    });
  }

  const hasAnyData =
    totalIncome > 0 ||
    totalExpenses > 0 ||
    totalOperatingCosts > 0 ||
    goalsReservedTotal > 0 ||
    activeDebtTotal > 0 ||
    input.accountsBalanceReais > 0;

  return {
    hasAnyData,
    monthlySeries,
    totals: {
      income: totalIncome,
      expenses: totalExpenses,
      operatingCosts: totalOperatingCosts,
      netProfit: totalNet,
      goalDeposits: totalGoalDeposits,
      freeBalance,
      deliveryGross: periodProfit.totals.grossRevenue,
      deliveryProfit: periodProfit.totals.operatingProfit,
    },
    indicators: {
      savingsRate,
      incomeCommitmentRate,
      deliveryProfitMargin,
      availableBalance,
      committedBalance,
      netWorth: currentNetWorth,
      goalsReservedTotal,
      activeDebtTotal,
    },
    expensesByCategory,
    scopeSplit: {
      personalIncome: round2(personalIncome),
      personalExpenses: round2(personalExpenses),
      professionalIncome: round2(professionalIncome),
      professionalExpenses: round2(professionalExpenses),
    },
    topExpenses,
    netWorthSeries,
    profitabilityBySource,
    alerts,
  };
}

/**
 * Escapa célula CSV segundo RFC 4180 e neutraliza injeção de fórmulas em planilhas (=, +, -, @).
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildAnalyticsCsv(result: AnalyticsResult): string {
  const header = [
    "Mês",
    "Receitas (R$)",
    "Despesas (R$)",
    "Custos Operacionais (R$)",
    "Lucro Líquido (R$)",
    "Aportes em Metas (R$)",
    "Saldo Livre (R$)",
    "Var. Receita (%)",
    "Var. Despesa (%)",
  ];
  const rows = result.monthlySeries.map((r) =>
    [
      r.month,
      r.income.toFixed(2).replace(".", ","),
      r.expenses.toFixed(2).replace(".", ","),
      r.operatingCosts.toFixed(2).replace(".", ","),
      r.netProfit.toFixed(2).replace(".", ","),
      r.goalDeposits.toFixed(2).replace(".", ","),
      r.freeBalance.toFixed(2).replace(".", ","),
      r.incomeMoMPercent != null ? r.incomeMoMPercent.toFixed(1).replace(".", ",") : "",
      r.expensesMoMPercent != null ? r.expensesMoMPercent.toFixed(1).replace(".", ",") : "",
    ]
      .map(escapeCsvCell)
      .join(";"),
  );

  return `\uFEFF${[header.map(escapeCsvCell).join(";"), ...rows].join("\r\n")}`;
}
