import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bike,
  BriefcaseBusiness,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Target,
  Wallet,
} from "lucide-react";
import { PageHeading, SectionTitle } from "@/components/shared/page-elements";
import { MonthlyPlanPanel } from "@/components/phase4/monthly-plan-panel";
import { Button } from "@/components/ui/button";
import {
  fetchAccounts,
  fetchContributions,
  fetchGoals,
  friendlyErrorMessage,
} from "@/lib/finance-api";
import {
  fetchDebts,
  fetchEmploymentEntries,
  fetchTransactions,
} from "@/lib/phase4-api";
import {
  fetchDeliveryPlatformEntries,
  fetchDeliveryShifts,
} from "@/lib/ops-api";
import { fetchPayrollEntries, fetchVehicleCosts } from "@/lib/phase5-api";
import { fetchFinancialGoalContributions } from "@/lib/phase6-api";
import { computeTrueProfitMetrics } from "@/lib/deliveryMetrics";
import {
  computeAccountBalances,
  computeCommittedVsAvailable,
  computeConsolidatedView,
} from "@/lib/personalFinance";
import { formatBrl, formatMoney } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

type DomainView = "consolidated" | "personal" | "professional";

function currentMonthIso() {
  return new Date().toISOString().slice(0, 7);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function ConsolidatedOverview({
  title = "Visão geral",
  description = "Acompanhe seu saldo real, financeiro pessoal, profissional e planejamento mensal.",
}: {
  title?: string;
  description?: string;
}) {
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIso);
  const [view, setView] = useState<DomainView>("consolidated");
  const [hidden, setHidden] = useState(false);

  const today = todayIso();

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });
  const goalsQuery = useQuery({
    queryKey: ["goals"],
    queryFn: fetchGoals,
    enabled: isSupabaseConfigured,
  });
  const contributionsQuery = useQuery({
    queryKey: ["contributions"],
    queryFn: () => fetchContributions(),
    enabled: isSupabaseConfigured,
  });
  const transactionsQuery = useQuery({
    queryKey: ["transactions"],
    queryFn: fetchTransactions,
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const employmentEntriesQuery = useQuery({
    queryKey: ["employment_entries", selectedMonth],
    queryFn: () => fetchEmploymentEntries(selectedMonth),
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const debtsQuery = useQuery({
    queryKey: ["debts"],
    queryFn: fetchDebts,
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const shiftsQuery = useQuery({
    queryKey: ["delivery_shifts"],
    queryFn: fetchDeliveryShifts,
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const deliveryEntriesQuery = useQuery({
    queryKey: ["delivery_platform_entries"],
    queryFn: fetchDeliveryPlatformEntries,
    enabled: isSupabaseConfigured,
    retry: false,
  });

  const payrollEntriesQuery = useQuery({
    queryKey: ["payroll_entries", selectedMonth],
    queryFn: () => fetchPayrollEntries({ referenceMonth: selectedMonth }),
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const vehicleCostsQuery = useQuery({
    queryKey: ["vehicle_costs"],
    queryFn: () => fetchVehicleCosts(),
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const financialGoalContribsQuery = useQuery({
    queryKey: ["financial_goal_contributions"],
    queryFn: () => fetchFinancialGoalContributions(),
    enabled: isSupabaseConfigured,
    retry: false,
  });

  const accounts = accountsQuery.data ?? [];
  const goals = goalsQuery.data ?? [];
  const allTransactions = transactionsQuery.data ?? [];
  const monthTransactions = useMemo(
    () => allTransactions.filter((t) => (t.paid_date || t.due_date).slice(0, 7) === selectedMonth),
    [allTransactions, selectedMonth],
  );
  // Mesmo critério de Relatórios: prioriza payroll_entries (Fase 5) e faz fallback para employment_entries (Fase 4).
  const monthEmployment = useMemo(() => {
    const p5 = payrollEntriesQuery.data ?? [];
    if (p5.length > 0) {
      return p5.map((e) => ({
        entry_type:
          e.entry_type === "thirteenth" || e.entry_type === "vacation" ? "other" : e.entry_type,
        amount: e.amount,
        status: e.status,
      }));
    }
    return employmentEntriesQuery.data ?? [];
  }, [payrollEntriesQuery.data, employmentEntriesQuery.data]);
  const debts = debtsQuery.data ?? [];

  const balances = useMemo(() => computeAccountBalances(accounts), [accounts]);

  // Prioriza aportes da Fase 6 (reais) se existirem; senão usa Fase 2 (centavos ÷ 100), sem duplicar.
  const monthGoalContributionsReais = useMemo(() => {
    const p6 = financialGoalContribsQuery.data ?? [];
    if (p6.length > 0) {
      return p6
        .filter((c) => c.contribution_date.slice(0, 7) === selectedMonth)
        .reduce((acc, c) => acc + (c.entry_type === "withdrawal" ? -Number(c.amount) : Number(c.amount)), 0);
    }
    const items = contributionsQuery.data ?? [];
    const centavos = items
      .filter((c) => c.contribution_date.slice(0, 7) === selectedMonth)
      .reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
    return centavos / 100;
  }, [financialGoalContribsQuery.data, contributionsQuery.data, selectedMonth]);

  const monthDeliveries = useMemo(() => {
    const shifts = (shiftsQuery.data ?? []).filter(
      (s) => s.shift_date.slice(0, 7) === selectedMonth,
    );
    const shiftIds = new Set(shifts.map((s) => s.id));
    const entries = (deliveryEntriesQuery.data ?? []).filter((e) => shiftIds.has(e.shift_id));
    return computeTrueProfitMetrics(shifts, entries).totals;
  }, [shiftsQuery.data, deliveryEntriesQuery.data, selectedMonth]);

  const monthVehicleCostsPaid = useMemo(
    () =>
      (vehicleCostsQuery.data ?? [])
        .filter((c) => {
          if (c.status !== "paid") return false;
          const ref = c.paid_date || c.due_date || c.created_at;
          return ref ? ref.slice(0, 7) === selectedMonth : false;
        })
        .reduce((sum, c) => sum + (Number(c.amount) || 0), 0),
    [vehicleCostsQuery.data, selectedMonth],
  );

  const personalMetrics = useMemo(
    () =>
      computeCommittedVsAvailable({
        transactions: monthTransactions.filter((t) => t.scope === "personal"),
        employmentEntries: monthEmployment,
        todayIso: today,
      }),
    [monthTransactions, monthEmployment, today],
  );

  const profTxMetrics = useMemo(
    () =>
      computeCommittedVsAvailable({
        transactions: monthTransactions.filter((t) => t.scope === "professional"),
        todayIso: today,
      }),
    [monthTransactions, today],
  );

  const consolidated = useMemo(
    () =>
      computeConsolidatedView({
        personalIncome: personalMetrics.receivedIncome,
        personalExpenses: personalMetrics.paidExpenses,
        professionalIncome: profTxMetrics.receivedIncome + monthDeliveries.grossRevenue,
        professionalExpenses:
          profTxMetrics.paidExpenses + monthDeliveries.operatingCosts + monthVehicleCostsPaid,
        goalContributionsReais: monthGoalContributionsReais,
      }),
    [
      personalMetrics,
      profTxMetrics,
      monthDeliveries,
      monthVehicleCostsPaid,
      monthGoalContributionsReais,
    ],
  );

  const activeDebtRemaining = useMemo(
    () =>
      debts
        .filter((d) => d.status !== "paid_off")
        .reduce((sum, d) => sum + (Number(d.remaining_balance) || 0), 0),
    [debts],
  );

  const mask = (formatted: string) => (hidden ? "R$ ••••••" : formatted);

  const currentSnapshot =
    view === "personal"
      ? consolidated.personal
      : view === "professional"
        ? consolidated.professional
        : consolidated.consolidated;

  const isLoading = accountsQuery.isLoading || goalsQuery.isLoading;
  const phase4Missing = Boolean(transactionsQuery.error || employmentEntriesQuery.error);
  const phase3Missing = Boolean(shiftsQuery.error || deliveryEntriesQuery.error);

  return (
    <>
      <PageHeading title={title} description={description}>
        <button
          className="icon-button visibility-button"
          aria-label={hidden ? "Mostrar valores do resumo" : "Ocultar valores do resumo"}
          onClick={() => setHidden(!hidden)}
        >
          {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
        <input
          type="month"
          aria-label="Mês de referência"
          className="native-select w-auto"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
        />
      </PageHeading>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {(
          [
            ["consolidated", "Consolidado"],
            ["personal", "Pessoal"],
            ["professional", "Profissional"],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={view === key ? "default" : "outline"}
            onClick={() => setView(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="panel goals-loading" role="status">
          <Loader2 size={22} className="animate-spin" /> Carregando visão consolidada...
        </div>
      ) : (
        <div className="space-y-5">
          <div className="stats-grid">
            <div className="stat-card featured">
              <div className="stat-top">
                <span>Saldo real total</span>
                <span className="stat-icon">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{mask(formatBrl(balances.totalBalance))}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Banco: {mask(formatBrl(balances.bankBalance))} · Espécie:{" "}
                  {mask(formatBrl(balances.cashBalance))}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>
                  Receitas ({view === "personal" ? "pessoal" : view === "professional" ? "prof." : "total"})
                </span>
                <span className="stat-icon">
                  <ArrowDownLeft size={18} />
                </span>
              </div>
              <div className="stat-value">{mask(formatBrl(currentSnapshot.income))}</div>
              <div className="stat-bottom">
                <span className="trend-text">Sem transferências internas</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>
                  Despesas ({view === "personal" ? "pessoal" : view === "professional" ? "prof." : "total"})
                </span>
                <span className="stat-icon negative">
                  <ArrowUpRight size={18} />
                </span>
              </div>
              <div className="stat-value">{mask(formatBrl(currentSnapshot.expenses))}</div>
              <div className="stat-bottom">
                <span className="trend-text">Aportes em metas não entram aqui</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Resultado líquido</span>
                <span className="stat-icon">
                  <Bike size={18} />
                </span>
              </div>
              <div className="stat-value">{mask(formatBrl(currentSnapshot.net))}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Aportes em metas: {mask(formatBrl(monthGoalContributionsReais))}
                </span>
              </div>
            </div>
          </div>

          {(phase4Missing || phase3Missing) && (
            <div className="panel" role="status">
              <p className="text-xs text-muted-foreground">
                {phase4Missing && (
                  <>
                    Execute{" "}
                    <strong>supabase/migrations/003_phase4_personal_and_job.sql</strong> no SQL
                    Editor do Supabase para ativar Emprego 12×36, Lançamentos, Dívidas e
                    Planejamento Mensal.{" "}
                  </>
                )}
                {phase3Missing && (
                  <>
                    Execute{" "}
                    <strong>supabase/migrations/002_phase3_professional_ops.sql</strong> para
                    incluir dados reais de entregas e motocicleta.
                  </>
                )}
              </p>
            </div>
          )}

          {/* Faixa rápida */}
          <div className="two-columns">
            <div className="panel space-y-3">
              <SectionTitle
                title="Separação Pessoal vs. Profissional"
                subtitle="Consolidado sem duplicar valores"
              />
              <div className="information-row">
                <span>Pessoal (líquido)</span>
                <strong>{mask(formatBrl(consolidated.personal.net))}</strong>
              </div>
              <div className="information-row">
                <span>Profissional (líquido)</span>
                <strong>{mask(formatBrl(consolidated.professional.net))}</strong>
              </div>
              <div className="information-row">
                <span>Dívidas ativas (saldo devedor)</span>
                <strong>{mask(formatBrl(activeDebtRemaining))}</strong>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button asChild variant="outline" size="sm">
                  <Link to="/financeiro">
                    Financeiro <ChevronRight size={14} />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link to="/trabalho">
                    <BriefcaseBusiness size={14} /> Trabalho
                  </Link>
                </Button>
              </div>
            </div>

            <div className="panel space-y-3">
              <SectionTitle
                title="Metas financeiras"
                subtitle={`${goals.length} meta(s) cadastrada(s)`}
              />
              {goalsQuery.isError ? (
                <p className="text-xs text-muted-foreground">
                  {friendlyErrorMessage(goalsQuery.error as Error)}
                </p>
              ) : goals.length === 0 ? (
                <div className="contributions-empty">
                  <Target size={20} />
                  <p>Nenhuma meta criada ainda. Comece definindo seu primeiro objetivo.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {goals.slice(0, 3).map((g) => {
                    const pct =
                      g.target_amount > 0
                        ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100))
                        : 0;
                    return (
                      <div key={g.id} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">{g.name}</span>
                          <span className="text-muted-foreground tabular-nums">
                            {mask(formatMoney(g.current_amount))} /{" "}
                            {mask(formatMoney(g.target_amount))}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
                          <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <Button asChild variant="outline" size="sm">
                <Link to="/metas">
                  Ver metas <ChevronRight size={14} />
                </Link>
              </Button>
            </div>
          </div>

          {!phase4Missing && (
            <MonthlyPlanPanel
              selectedMonth={selectedMonth}
              realIncome={consolidated.consolidated.income}
              realExpenses={consolidated.consolidated.expenses}
              realGoalContributions={monthGoalContributionsReais}
            />
          )}
        </div>
      )}
    </>
  );
}
