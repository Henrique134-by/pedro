import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BarChart3,
  Download,
  Info,
  Loader2,
  Percent,
  Printer,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { PageHeading, SectionTitle } from "@/components/shared/page-elements";
import { Button } from "@/components/ui/button";
import { fetchAccounts } from "@/lib/finance-api";
import {
  fetchCategories,
  fetchDebtPayments,
  fetchDebts,
  fetchEmploymentEntries,
  fetchTransactions,
} from "@/lib/phase4-api";
import {
  fetchDeliveryPlatformEntries,
  fetchDeliveryShifts,
} from "@/lib/ops-api";
import { fetchPayrollEntries, fetchVehicleCosts } from "@/lib/phase5-api";
import {
  fetchFinancialGoalContributions,
  fetchFinancialGoals,
} from "@/lib/phase6-api";
import {
  buildAnalyticsCsv,
  computeFinancialAnalytics,
  resolvePeriodMonths,
  type ReportPeriodPreset,
  type ReportScope,
} from "@/lib/analytics";
import { formatBrl } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

const PIE_COLORS = ["#10b981", "#34d399", "#059669", "#6ee7b7", "#64748b", "#94a3b8", "#475569"];

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthIso() {
  return new Date().toISOString().slice(0, 7);
}

function formatDateBr(iso: string) {
  return iso.slice(0, 10).split("-").reverse().join("/");
}

export function ReportsIntelligencePage() {
  const today = todayIso();
  const [preset, setPreset] = useState<ReportPeriodPreset>("last6");
  const [scope, setScope] = useState<ReportScope>("consolidated");
  const [customStart, setCustomStart] = useState(currentMonthIso);
  const [customEnd, setCustomEnd] = useState(currentMonthIso);

  const months = useMemo(
    () =>
      resolvePeriodMonths({
        preset,
        todayIso: today,
        customStartMonth: customStart,
        customEndMonth: customEnd,
      }),
    [preset, today, customStart, customEnd],
  );

  // Consultas reais com retry: false nas tabelas opcionais de fases anteriores
  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });
  const transactionsQuery = useQuery({
    queryKey: ["transactions"],
    queryFn: fetchTransactions,
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: fetchCategories,
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const shiftsQuery = useQuery({
    queryKey: ["delivery_shifts"],
    queryFn: fetchDeliveryShifts,
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const platformEntriesQuery = useQuery({
    queryKey: ["delivery_platform_entries"],
    queryFn: fetchDeliveryPlatformEntries,
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const payrollQuery = useQuery({
    queryKey: ["payroll_entries", "all"],
    queryFn: () => fetchPayrollEntries(),
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const legacyEmploymentQuery = useQuery({
    queryKey: ["employment_entries", "all"],
    queryFn: () => fetchEmploymentEntries(),
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const vehicleCostsQuery = useQuery({
    queryKey: ["vehicle_costs"],
    queryFn: () => fetchVehicleCosts(),
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const goalsQuery = useQuery({
    queryKey: ["financial_goals"],
    queryFn: fetchFinancialGoals,
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const goalContribsQuery = useQuery({
    queryKey: ["financial_goal_contributions"],
    queryFn: () => fetchFinancialGoalContributions(),
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const debtsQuery = useQuery({
    queryKey: ["debts"],
    queryFn: fetchDebts,
    enabled: isSupabaseConfigured,
    retry: false,
  });
  const debtPaymentsQuery = useQuery({
    queryKey: ["debt_payments"],
    queryFn: () => fetchDebtPayments(),
    enabled: isSupabaseConfigured,
    retry: false,
  });

  const accountsBalanceReais = useMemo(
    () =>
      (accountsQuery.data ?? []).reduce((s, a) => s + (Number(a.current_balance) || 0), 0) / 100,
    [accountsQuery.data],
  );

  // Usa payroll_entries (Fase 5) se houver registros; caso contrário fallback para employment_entries (Fase 4)
  const effectivePayrollEntries = useMemo(() => {
    const p5 = payrollQuery.data ?? [];
    if (p5.length > 0) return p5;
    return legacyEmploymentQuery.data ?? [];
  }, [payrollQuery.data, legacyEmploymentQuery.data]);

  const analytics = useMemo(
    () =>
      computeFinancialAnalytics({
        months,
        scope,
        todayIso: today,
        accountsBalanceReais,
        transactions: transactionsQuery.data ?? [],
        categories: categoriesQuery.data ?? [],
        shifts: shiftsQuery.data ?? [],
        platformEntries: platformEntriesQuery.data ?? [],
        payrollEntries: effectivePayrollEntries,
        vehicleCosts: vehicleCostsQuery.data ?? [],
        goals: goalsQuery.data ?? [],
        goalEntries: goalContribsQuery.data ?? [],
        debts: debtsQuery.data ?? [],
        debtPayments: debtPaymentsQuery.data ?? [],
      }),
    [
      months,
      scope,
      today,
      accountsBalanceReais,
      transactionsQuery.data,
      categoriesQuery.data,
      shiftsQuery.data,
      platformEntriesQuery.data,
      effectivePayrollEntries,
      vehicleCostsQuery.data,
      goalsQuery.data,
      goalContribsQuery.data,
      debtsQuery.data,
      debtPaymentsQuery.data,
    ],
  );

  function handleExportCsv() {
    const csv = buildAnalyticsCsv(analytics);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `meu-capital-relatorio-${scope}-${months[0]}-a-${months[months.length - 1]}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const isLoading = accountsQuery.isLoading || transactionsQuery.isLoading;

  return (
    <div className="space-y-5 reports-printable">
      <PageHeading
        title="Relatórios e inteligência"
        description="Comparativos mensais, indicadores reais, evolução patrimonial, rentabilidade e alertas automáticos."
      >
        <div className="flex flex-wrap gap-2 no-print">
          <Button
            variant="outline"
            size="sm"
            disabled={!analytics.hasAnyData}
            onClick={handleExportCsv}
          >
            <Download size={15} /> Exportar CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer size={15} /> Imprimir / PDF
          </Button>
        </div>
      </PageHeading>

      {/* Filtros globais */}
      <section className="panel no-print space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["month", "Mês atual"],
                ["last3", "3 meses"],
                ["last6", "6 meses"],
                ["last12", "12 meses"],
                ["custom", "Personalizado"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={preset === key ? "default" : "outline"}
                onClick={() => setPreset(key)}
              >
                {label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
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
                variant={scope === key ? "default" : "ghost"}
                onClick={() => setScope(key)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        {preset === "custom" && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="text-xs text-muted-foreground flex items-center gap-2">
              De:
              <input
                type="month"
                className="native-select w-auto"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
            </label>
            <label className="text-xs text-muted-foreground flex items-center gap-2">
              Até:
              <input
                type="month"
                className="native-select w-auto"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </label>
          </div>
        )}
      </section>

      {isLoading && (
        <div className="panel goals-loading" role="status">
          <Loader2 size={22} className="animate-spin" /> Consolidando relatórios reais...
        </div>
      )}

      {!isLoading && !analytics.hasAnyData && (
        <div className="panel empty-panel">
          <BarChart3 size={36} />
          <h2>Ainda não há dados suficientes para relatórios</h2>
          <p>
            Cadastre suas contas, lançamentos pessoais, jornadas de entregas, emprego formal ou
            metas financeiras para desbloquear gráficos e indicadores reais.
          </p>
        </div>
      )}

      {!isLoading && analytics.hasAnyData && (
        <>
          {/* Painel de indicadores */}
          <div className="stats-grid">
            <div className="stat-card featured">
              <div className="stat-top">
                <span>Patrimônio líquido</span>
                <span className="stat-icon">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(analytics.indicators.netWorth)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Metas: {formatBrl(analytics.indicators.goalsReservedTotal)} · Dívidas:{" "}
                  {formatBrl(analytics.indicators.activeDebtTotal)}
                </span>
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span>Taxa de poupança</span>
                <span className="stat-icon">
                  <Percent size={18} />
                </span>
              </div>
              <div className="stat-value">
                {analytics.indicators.savingsRate !== null
                  ? `${analytics.indicators.savingsRate}%`
                  : "—"}
              </div>
              <div className="stat-bottom">
                <span className="trend-text">Saldo livre: {formatBrl(analytics.totals.freeBalance)}</span>
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span>Comprometimento</span>
                <span className="stat-icon negative">
                  <BarChart3 size={18} />
                </span>
              </div>
              <div className="stat-value">
                {analytics.indicators.incomeCommitmentRate !== null
                  ? `${analytics.indicators.incomeCommitmentRate}%`
                  : "—"}
              </div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Disp.: {formatBrl(analytics.indicators.availableBalance)} · Comp.:{" "}
                  {formatBrl(analytics.indicators.committedBalance)}
                </span>
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <span>Margem das entregas</span>
                <span className="stat-icon">
                  <TrendingUp size={18} />
                </span>
              </div>
              <div className="stat-value">
                {analytics.indicators.deliveryProfitMargin !== null
                  ? `${analytics.indicators.deliveryProfitMargin}%`
                  : "—"}
              </div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Lucro: {formatBrl(analytics.totals.deliveryProfit)}
                </span>
              </div>
            </div>
          </div>

          {/* Alertas automáticos */}
          {analytics.alerts.length > 0 && (
            <section className="panel space-y-2">
              <SectionTitle
                title="Alertas e insights automáticos"
                subtitle="Gerados exclusivamente a partir dos seus registros reais"
              />
              <div className="space-y-2 mt-3">
                {analytics.alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`rounded-lg border p-3 flex items-start gap-3 ${
                      alert.severity === "warning"
                        ? "border-destructive/40 bg-destructive/10"
                        : "border-primary/30 bg-primary/10"
                    }`}
                  >
                    {alert.severity === "warning" ? (
                      <AlertTriangle size={18} className="text-destructive shrink-0 mt-0.5" />
                    ) : (
                      <Info size={18} className="text-primary shrink-0 mt-0.5" />
                    )}
                    <div>
                      <strong className="text-sm block">{alert.title}</strong>
                      <span className="text-xs text-muted-foreground">{alert.description}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Gráficos principais */}
          <div className="charts-grid">
            <section className="panel space-y-3">
              <SectionTitle
                title="Receitas vs. Despesas"
                subtitle="Comparativo mensal (transferências e metas excluídas)"
              />
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.monthlySeries.map((r) => ({
                      label: r.label,
                      Receitas: r.income,
                      Saídas: Math.round((r.expenses + r.operatingCosts) * 100) / 100,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="label" stroke="rgba(255,255,255,0.5)" fontSize={11} />
                    <YAxis
                      stroke="rgba(255,255,255,0.5)"
                      fontSize={11}
                      tickFormatter={(v) => `R$${Math.round(Number(v))}`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#14181a",
                        border: "1px solid rgba(255,255,255,0.12)",
                        borderRadius: 10,
                      }}
                      formatter={(val: unknown) => formatBrl(Number(val ?? 0))}
                    />
                    <Legend />
                    <Bar dataKey="Receitas" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Saídas" fill="#64748b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="panel space-y-3">
              <SectionTitle
                title="Evolução patrimonial"
                subtitle="Contas + metas reservadas − saldo devedor"
              />
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.netWorthSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="label" stroke="rgba(255,255,255,0.5)" fontSize={11} />
                    <YAxis
                      stroke="rgba(255,255,255,0.5)"
                      fontSize={11}
                      tickFormatter={(v) => `R$${Math.round(Number(v))}`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#14181a",
                        border: "1px solid rgba(255,255,255,0.12)",
                        borderRadius: 10,
                      }}
                      formatter={(val: unknown) => formatBrl(Number(val ?? 0))}
                    />
                    <Area
                      type="monotone"
                      dataKey="netWorth"
                      name="Patrimônio líquido"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Gastos por categoria + Rentabilidade por fonte */}
          <div className="charts-grid">
            <section className="panel space-y-3">
              <SectionTitle
                title="Gastos por categoria"
                subtitle="Distribuição real no período selecionado"
              />
              {analytics.expensesByCategory.length === 0 ? (
                <div className="contributions-empty">
                  <BarChart3 size={20} />
                  <p>Nenhuma despesa paga ou custo operacional neste período.</p>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4 items-center">
                  <div className="h-[220px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={analytics.expensesByCategory}
                          dataKey="amount"
                          nameKey="name"
                          innerRadius={52}
                          outerRadius={82}
                          paddingAngle={2}
                        >
                          {analytics.expensesByCategory.map((entry, idx) => (
                            <Cell key={entry.categoryId} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#14181a",
                            border: "1px solid rgba(255,255,255,0.12)",
                            borderRadius: 10,
                          }}
                          formatter={(val: unknown) => formatBrl(Number(val ?? 0))}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-1.5">
                    {analytics.expensesByCategory.slice(0, 6).map((cat, idx) => (
                      <div className="information-row" key={cat.categoryId}>
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                          />
                          {cat.name}
                        </span>
                        <strong className="tabular-nums text-xs">
                          {formatBrl(cat.amount)} ({cat.percent}%)
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="panel space-y-3">
              <SectionTitle
                title="Rentabilidade por fonte de renda"
                subtitle="Emprego formal vs. plataformas de entregas"
              />
              {analytics.profitabilityBySource.length === 0 ? (
                <div className="contributions-empty">
                  <TrendingUp size={20} />
                  <p>Nenhuma receita de emprego formal ou entregas registrada neste período.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {analytics.profitabilityBySource.map((src) => (
                    <div
                      key={src.key}
                      className="rounded-lg border border-border bg-background/40 p-3 space-y-1"
                    >
                      <div className="flex justify-between text-sm">
                        <strong>{src.label}</strong>
                        <strong className="text-primary tabular-nums">
                          {formatBrl(src.netProfit)}
                        </strong>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Bruto: {formatBrl(src.grossRevenue)} · Custos/desc.:{" "}
                        {formatBrl(src.operatingCosts)}
                        {src.marginPercent !== null ? ` · Margem: ${src.marginPercent}%` : ""}
                        {src.profitPerHour !== null
                          ? ` · ${formatBrl(src.profitPerHour)}/h`
                          : ""}
                        {src.profitPerKm !== null ? ` · ${formatBrl(src.profitPerKm)}/km` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Ranking de maiores gastos + Comparativo Pessoal vs Profissional */}
          <div className="two-columns">
            <section className="panel">
              <SectionTitle title="Maiores gastos do período" subtitle="Top despesas pagas" />
              {analytics.topExpenses.length === 0 ? (
                <div className="contributions-empty mt-3">
                  <Wallet size={20} />
                  <p>Nenhuma despesa registrada neste período.</p>
                </div>
              ) : (
                <div className="contributions-list mt-3">
                  {analytics.topExpenses.map((e) => (
                    <div className="information-row" key={e.id}>
                      <span className="truncate">
                        {e.description}{" "}
                        <small className="text-muted-foreground">
                          ({formatDateBr(e.date)} · {e.category})
                        </small>
                      </span>
                      <strong className="tabular-nums">{formatBrl(e.amount)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="panel">
              <SectionTitle
                title="Pessoal vs. Profissional"
                subtitle="Totais do período sem dupla contagem"
              />
              <div className="space-y-2 mt-3">
                <div className="information-row">
                  <span>Receitas pessoais</span>
                  <strong className="text-primary tabular-nums">
                    {formatBrl(analytics.scopeSplit.personalIncome)}
                  </strong>
                </div>
                <div className="information-row">
                  <span>Despesas pessoais</span>
                  <strong className="tabular-nums">
                    {formatBrl(analytics.scopeSplit.personalExpenses)}
                  </strong>
                </div>
                <div className="information-row">
                  <span>Receitas profissionais</span>
                  <strong className="text-primary tabular-nums">
                    {formatBrl(analytics.scopeSplit.professionalIncome)}
                  </strong>
                </div>
                <div className="information-row">
                  <span>Despesas / custos profissionais</span>
                  <strong className="tabular-nums">
                    {formatBrl(analytics.scopeSplit.professionalExpenses)}
                  </strong>
                </div>
                <div className="information-row">
                  <span>Aportes líquidos em metas</span>
                  <strong className="text-primary tabular-nums">
                    {formatBrl(analytics.totals.goalDeposits)}
                  </strong>
                </div>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
