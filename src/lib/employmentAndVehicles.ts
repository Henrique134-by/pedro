/**
 * Motor puro de cálculos da Fase 5:
 * - Projeção de escalas configuráveis (12x36, 5x2, 6x1 e custom) em UTC
 * - Resumo mensal da folha de pagamento (bruto, adiantamentos, descontos, líquido previsto e recebido)
 * - Custos operacionais de veículos (fixo vs. variável, mensal, acumulado e custo médio por km real)
 */

export type ScheduleType = "12x36" | "5x2" | "6x1" | "custom";
export type ShiftPeriod = "day" | "night" | "mixed";

export type PayrollEntryType =
  | "salary"
  | "advance"
  | "night_bonus"
  | "overtime"
  | "benefit"
  | "discount"
  | "thirteenth"
  | "vacation"
  | "other";

export type PayrollEntryStatus = "expected" | "received" | "deducted";

export type VehicleType = "motorcycle" | "car" | "other";
export type VehicleOwnershipType = "owned" | "rented";
export type VehicleRentalPeriod = "daily" | "weekly" | "monthly";
export type VehicleCostType = "fixed" | "variable";
export type VehicleCostStatus = "pending" | "paid";
export type VehicleCostCategory =
  | "rental"
  | "preventive_maintenance"
  | "corrective_maintenance"
  | "oil_change"
  | "tires"
  | "parts"
  | "insurance"
  | "tax"
  | "wash"
  | "other";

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

function positiveModulo(n: number, mod: number): number {
  return ((n % mod) + mod) % mod;
}

export type ProjectedScheduleDay = {
  date: string; // YYYY-MM-DD
  dayOfMonth: number;
  weekday: number; // 0 = dom .. 6 = sáb
  isWorkDay: boolean | null; // null para escala custom
  shiftPeriod: ShiftPeriod;
};

export type ProjectedSchedule = {
  scheduleType: ScheduleType;
  year: number;
  month: number; // 1..12
  days: ProjectedScheduleDay[];
  workDaysCount: number;
  offDaysCount: number;
  isCustom: boolean;
};

/**
 * Projeta dias de trabalho e folga para qualquer mês usando aritmética UTC.
 * - `12x36`: 1 dia trabalhado, 1 dia de folga (ciclo de 2 dias a partir de `referenceDate`).
 * - `5x2`: 5 dias trabalhados, 2 dias de folga (ciclo de 7 dias a partir de `referenceDate`).
 * - `6x1`: 6 dias trabalhados, 1 dia de folga (ciclo de 7 dias a partir de `referenceDate`).
 * - `custom`: retorna `isWorkDay: null` para não inventar escala fixa.
 */
export function projectWorkSchedule(input: {
  scheduleType: ScheduleType;
  referenceDate: string;
  year: number;
  month: number;
  shiftPeriod?: ShiftPeriod;
}): ProjectedSchedule {
  const { scheduleType, referenceDate, year, month, shiftPeriod = "day" } = input;
  const refTs = parseIsoDateUtc(referenceDate);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days: ProjectedScheduleDay[] = [];
  let workDaysCount = 0;
  let offDaysCount = 0;
  const isCustom = scheduleType === "custom";

  for (let day = 1; day <= daysInMonth; day++) {
    const ts = Date.UTC(year, month - 1, day);
    const weekday = new Date(ts).getUTCDay();
    let isWorkDay: boolean | null = null;

    if (!isCustom && refTs !== null) {
      const diffDays = Math.round((ts - refTs) / MS_PER_DAY);
      if (scheduleType === "12x36") {
        isWorkDay = positiveModulo(diffDays, 2) === 0;
      } else if (scheduleType === "5x2") {
        isWorkDay = positiveModulo(diffDays, 7) < 5;
      } else if (scheduleType === "6x1") {
        isWorkDay = positiveModulo(diffDays, 7) < 6;
      }
    }

    if (isWorkDay === true) workDaysCount += 1;
    else if (isWorkDay === false) offDaysCount += 1;

    days.push({
      date: formatUtcDate(ts),
      dayOfMonth: day,
      weekday,
      isWorkDay,
      shiftPeriod,
    });
  }

  return {
    scheduleType,
    year,
    month,
    days,
    workDaysCount,
    offDaysCount,
    isCustom,
  };
}

export type PayrollEntryForSummary = {
  entry_type: PayrollEntryType;
  amount: number;
  status: PayrollEntryStatus;
};

export type PayrollSummary = {
  grossExpected: number;
  grossReceived: number;
  advancesExpected: number;
  advancesSettled: number;
  discountsExpected: number;
  discountsSettled: number;
  totalDeductionsExpected: number;
  totalDeductionsSettled: number;
  netExpected: number;
  netReceived: number;
  byType: Record<PayrollEntryType, number>;
};

export function isPayrollDeductionType(type: PayrollEntryType): boolean {
  return type === "advance" || type === "discount";
}

/**
 * Calcula o resumo mensal da folha:
 * bruto (salário + adicional noturno + hora extra + benefícios + 13º + férias + outros)
 * menos adiantamentos e descontos = líquido previsto e líquido efetivamente recebido.
 */
export function computePayrollSummary(entries: PayrollEntryForSummary[]): PayrollSummary {
  const byType: Record<PayrollEntryType, number> = {
    salary: 0,
    advance: 0,
    night_bonus: 0,
    overtime: 0,
    benefit: 0,
    discount: 0,
    thirteenth: 0,
    vacation: 0,
    other: 0,
  };

  let grossExpected = 0;
  let grossReceived = 0;
  let advancesExpected = 0;
  let advancesSettled = 0;
  let discountsExpected = 0;
  let discountsSettled = 0;

  for (const entry of entries) {
    const amount = Number(entry.amount) || 0;
    byType[entry.entry_type] = round2((byType[entry.entry_type] ?? 0) + amount);

    if (entry.entry_type === "advance") {
      advancesExpected += amount;
      if (entry.status === "deducted" || entry.status === "received") {
        advancesSettled += amount;
      }
    } else if (entry.entry_type === "discount") {
      discountsExpected += amount;
      if (entry.status === "deducted" || entry.status === "received") {
        discountsSettled += amount;
      }
    } else {
      grossExpected += amount;
      if (entry.status === "received") {
        grossReceived += amount;
      }
    }
  }

  grossExpected = round2(grossExpected);
  grossReceived = round2(grossReceived);
  advancesExpected = round2(advancesExpected);
  advancesSettled = round2(advancesSettled);
  discountsExpected = round2(discountsExpected);
  discountsSettled = round2(discountsSettled);

  const totalDeductionsExpected = round2(advancesExpected + discountsExpected);
  const totalDeductionsSettled = round2(advancesSettled + discountsSettled);

  return {
    grossExpected,
    grossReceived,
    advancesExpected,
    advancesSettled,
    discountsExpected,
    discountsSettled,
    totalDeductionsExpected,
    totalDeductionsSettled,
    netExpected: round2(grossExpected - totalDeductionsExpected),
    netReceived: round2(grossReceived - totalDeductionsSettled),
    byType,
  };
}

export type VehicleCostForSummary = {
  cost_type: VehicleCostType;
  category: VehicleCostCategory;
  amount: number;
  odometer_km: number | null;
  due_date: string | null;
  paid_date: string | null;
  status: VehicleCostStatus;
  created_at: string;
};

export type VehicleCostSummary = {
  accumulatedTotal: number;
  accumulatedFixed: number;
  accumulatedVariable: number;
  monthlyTotal: number;
  monthlyFixed: number;
  monthlyVariable: number;
  paidTotal: number;
  pendingTotal: number;
  monthlyPendingTotal: number;
  distanceKm: number | null;
  costPerKm: number | null;
  byCategory: Record<VehicleCostCategory, number>;
};

function getCostMonth(cost: VehicleCostForSummary): string {
  const ref = cost.paid_date || cost.due_date || cost.created_at;
  return ref ? ref.slice(0, 7) : "";
}

/**
 * Resume custos operacionais de veículos:
 * - separa fixos vs. variáveis (mensal e acumulado)
 * - separa pagos vs. pendentes
 * - calcula custo médio por km SOMENTE quando há pelo menos dois odômetros distintos e crescentes.
 */
export function computeVehicleCostSummary(input: {
  costs: VehicleCostForSummary[];
  referenceMonth: string;
}): VehicleCostSummary {
  const { costs, referenceMonth } = input;
  const byCategory: Record<VehicleCostCategory, number> = {
    rental: 0,
    preventive_maintenance: 0,
    corrective_maintenance: 0,
    oil_change: 0,
    tires: 0,
    parts: 0,
    insurance: 0,
    tax: 0,
    wash: 0,
    other: 0,
  };

  let accumulatedFixed = 0;
  let accumulatedVariable = 0;
  let monthlyFixed = 0;
  let monthlyVariable = 0;
  let paidTotal = 0;
  let pendingTotal = 0;
  let monthlyPendingTotal = 0;

  let minOdometer: number | null = null;
  let maxOdometer: number | null = null;

  for (const cost of costs) {
    const amount = Number(cost.amount) || 0;
    const isMonth = getCostMonth(cost) === referenceMonth;

    byCategory[cost.category] = round2((byCategory[cost.category] ?? 0) + amount);

    if (cost.cost_type === "fixed") {
      accumulatedFixed += amount;
      if (isMonth) monthlyFixed += amount;
    } else {
      accumulatedVariable += amount;
      if (isMonth) monthlyVariable += amount;
    }

    if (cost.status === "paid") {
      paidTotal += amount;
    } else {
      pendingTotal += amount;
      if (isMonth) monthlyPendingTotal += amount;
    }

    if (cost.odometer_km != null && Number.isFinite(cost.odometer_km) && cost.odometer_km > 0) {
      if (minOdometer === null || cost.odometer_km < minOdometer) minOdometer = cost.odometer_km;
      if (maxOdometer === null || cost.odometer_km > maxOdometer) maxOdometer = cost.odometer_km;
    }
  }

  accumulatedFixed = round2(accumulatedFixed);
  accumulatedVariable = round2(accumulatedVariable);
  monthlyFixed = round2(monthlyFixed);
  monthlyVariable = round2(monthlyVariable);
  paidTotal = round2(paidTotal);
  pendingTotal = round2(pendingTotal);
  monthlyPendingTotal = round2(monthlyPendingTotal);

  const accumulatedTotal = round2(accumulatedFixed + accumulatedVariable);
  const monthlyTotal = round2(monthlyFixed + monthlyVariable);

  let distanceKm: number | null = null;
  let costPerKm: number | null = null;
  if (minOdometer !== null && maxOdometer !== null && maxOdometer > minOdometer) {
    distanceKm = round2(maxOdometer - minOdometer);
    costPerKm = round2(accumulatedTotal / distanceKm);
  }

  return {
    accumulatedTotal,
    accumulatedFixed,
    accumulatedVariable,
    monthlyTotal,
    monthlyFixed,
    monthlyVariable,
    paidTotal,
    pendingTotal,
    monthlyPendingTotal,
    distanceKm,
    costPerKm,
    byCategory,
  };
}
