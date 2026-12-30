import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Target, TrendingUp } from "lucide-react";
import { SectionTitle } from "@/components/shared/page-elements";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { friendlyErrorMessage } from "@/lib/finance-api";
import {
  fetchDebtPayments,
  fetchEmploymentEntries,
  fetchTransactions,
} from "@/lib/phase4-api";
import {
  fetchBudgetPlans,
  fetchFinancialGoalContributions,
  upsertBudgetPlan,
  type BudgetPlan,
} from "@/lib/phase6-api";
import {
  computeBudgetComparison,
  type BudgetPeriodType,
} from "@/lib/financialPlanning";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

function currentMonthIso() {
  return new Date().toISOString().slice(0, 7);
}

function toInputDecimal(v: number | null | undefined) {
  if (v == null || !Number.isFinite(v) || v === 0) return "";
  return String(v).replace(".", ",");
}

export function BudgetPlanPanel() {
  const [periodType, setPeriodType] = useState<BudgetPeriodType>("monthly");
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIso);
  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()));
  const [editOpen, setEditOpen] = useState(false);

  const referencePeriod = periodType === "monthly" ? selectedMonth : selectedYear;

  const plansQuery = useQuery({
    queryKey: ["budget_plans"],
    queryFn: fetchBudgetPlans,
    enabled: isSupabaseConfigured,
  });

  const transactionsQuery = useQuery({
    queryKey: ["transactions"],
    queryFn: fetchTransactions,
    enabled: isSupabaseConfigured,
    retry: false,
  });

  const employmentQuery = useQuery({
    queryKey: ["employment_entries", "all"],
    queryFn: () => fetchEmploymentEntries(),
    enabled: isSupabaseConfigured,
    retry: false,
  });

  const debtPaymentsQuery = useQuery({
    queryKey: ["debt_payments"],
    queryFn: () => fetchDebtPayments(),
    enabled: isSupabaseConfigured,
    retry: false,
  });

  const goalContribsQuery = useQuery({
    queryKey: ["financial_goal_contributions"],
    queryFn: () => fetchFinancialGoalContributions(),
    enabled: isSupabaseConfigured,
    retry: false,
  });

  const currentPlan = useMemo(
    () =>
      (plansQuery.data ?? []).find(
        (p) => p.period_type === periodType && p.reference_period === referencePeriod,
      ) ?? null,
    [plansQuery.data, periodType, referencePeriod],
  );

  const realized = useMemo(() => {
    const matchPeriod = (iso: string) =>
      periodType === "monthly"
        ? iso.slice(0, 7) === referencePeriod
        : iso.slice(0, 4) === referencePeriod;

    let realIncome = 0;
    let realExpenses = 0;
    for (const tx of transactionsQuery.data ?? []) {
      if (!matchPeriod(tx.paid_date || tx.due_date)) continue;
      if (tx.status !== "paid") continue;
      if (tx.type === "income") realIncome += tx.amount;
      else realExpenses += tx.amount;
    }

    for (const emp of employmentQuery.data ?? []) {
      const ref = emp.reference_month;
      const matches = periodType === "monthly" ? ref === referencePeriod : ref.slice(0, 4) === referencePeriod;
      if (!matches) continue;
      if (emp.entry_type === "discount" && emp.status === "deducted") realExpenses += emp.amount;
      else if (emp.entry_type !== "discount" && emp.status === "received") realIncome += emp.amount;
    }

    const realDebtPayments = (debtPaymentsQuery.data ?? [])
      .filter((p) => matchPeriod(p.payment_date))
      .reduce((sum, p) => sum + p.amount, 0);

    const realGoalDeposits = (goalContribsQuery.data ?? [])
      .filter((c) => matchPeriod(c.contribution_date))
      .reduce((sum, c) => sum + (c.entry_type === "withdrawal" ? -c.amount : c.amount), 0);

    return { realIncome, realExpenses, realDebtPayments, realGoalDeposits };
  }, [
    periodType,
    referencePeriod,
    transactionsQuery.data,
    employmentQuery.data,
    debtPaymentsQuery.data,
    goalContribsQuery.data,
  ]);

  const comp = useMemo(
    () =>
      computeBudgetComparison({
        plan: currentPlan,
        ...realized,
      }),
    [currentPlan, realized],
  );

  if (plansQuery.isLoading) {
    return (
      <div className="panel goals-loading" role="status">
        <Loader2 size={22} className="animate-spin" /> Carregando planejamento...
      </div>
    );
  }

  if (plansQuery.isError) {
    return (
      <div className="panel empty-panel" role="alert">
        <Target size={34} />
        <h2>Não foi possível carregar o planejamento</h2>
        <p>{friendlyErrorMessage(plansQuery.error as Error)}</p>
        <p className="form-hint">
          Execute <strong>supabase/migrations/005_phase6_financial_planning.sql</strong> no SQL
          Editor do Supabase se ainda não tiver aplicado.
        </p>
        <Button variant="outline" onClick={() => plansQuery.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  const pct = (real: number, planned: number) =>
    planned > 0 ? Math.min(100, Math.round((Math.max(0, real) / planned) * 100)) : 0;

  return (
    <div className="space-y-5">
      <section className="panel">
        <SectionTitle
          title={`Planejamento ${periodType === "monthly" ? "mensal" : "anual"}`}
          subtitle="Compare planejado vs. realizado sem misturar aportes em metas com despesas."
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={periodType === "monthly" ? "default" : "outline"}
              onClick={() => setPeriodType("monthly")}
            >
              Mensal
            </Button>
            <Button
              size="sm"
              variant={periodType === "annual" ? "default" : "outline"}
              onClick={() => setPeriodType("annual")}
            >
              Anual
            </Button>
            {periodType === "monthly" ? (
              <input
                type="month"
                aria-label="Mês do planejamento"
                className="native-select w-auto"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
              />
            ) : (
              <input
                type="number"
                inputMode="numeric"
                min={2020}
                max={2100}
                aria-label="Ano do planejamento"
                className="native-select w-24"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
              />
            )}
            <Button size="sm" onClick={() => setEditOpen(true)}>
              <Pencil size={14} /> {currentPlan ? "Editar plano" : "Definir plano"}
            </Button>
          </div>
        </SectionTitle>

        {!currentPlan && (
          <div className="contributions-empty mt-4">
            <Target size={22} />
            <p>
              Nenhum orçamento definido para <strong>{referencePeriod}</strong>. Defina suas
              previsões para acompanhar o realizado.
            </p>
          </div>
        )}

        <div className="two-columns mt-4">
          <div className="rounded-xl border border-border bg-background/50 p-4 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Receitas</span>
              <strong className="tabular-nums text-primary">
                {formatBrl(comp.realIncome)} / {formatBrl(comp.plannedIncome)}
              </strong>
            </div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${pct(comp.realIncome, comp.plannedIncome)}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {comp.incomeDelta >= 0
                ? `${formatBrl(comp.incomeDelta)} acima do previsto`
                : `Faltam ${formatBrl(Math.abs(comp.incomeDelta))} para o previsto`}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-background/50 p-4 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Despesas comuns</span>
              <strong className="tabular-nums">
                {formatBrl(comp.realExpenses)} / {formatBrl(comp.plannedExpenses)}
              </strong>
            </div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden">
              <div
                className={`h-full transition-all ${
                  comp.expensesAvailable < 0 ? "bg-destructive" : "bg-primary"
                }`}
                style={{ width: `${pct(comp.realExpenses, comp.plannedExpenses)}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {comp.expensesAvailable >= 0
                ? `Ainda pode gastar ${formatBrl(comp.expensesAvailable)}`
                : `Ultrapassou em ${formatBrl(Math.abs(comp.expensesAvailable))}`}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-background/50 p-4 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Pagamentos de dívidas</span>
              <strong className="tabular-nums">
                {formatBrl(comp.realDebtPayments)} / {formatBrl(comp.plannedDebtPayments)}
              </strong>
            </div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${pct(comp.realDebtPayments, comp.plannedDebtPayments)}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              Restam {formatBrl(comp.debtPaymentsRemaining)} planejados no período
            </p>
          </div>

          <div className="rounded-xl border border-border bg-background/50 p-4 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Aportes em metas (líq.)</span>
              <strong className="tabular-nums text-primary">
                {formatBrl(comp.realGoalDeposits)} / {formatBrl(comp.plannedGoals)}
              </strong>
            </div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${pct(comp.realGoalDeposits, comp.plannedGoals)}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              Faltam {formatBrl(comp.goalsRemaining)} para o aporte planejado
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-background/50 p-4 mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs text-muted-foreground block">
              Saldo real após despesas, dívidas e metas
            </span>
            <strong
              className={`text-2xl tabular-nums ${
                comp.realBalanceAfterGoalsAndDebts < 0 ? "text-destructive" : "text-primary"
              }`}
            >
              {formatBrl(comp.realBalanceAfterGoalsAndDebts)}
            </strong>
          </div>
          <div className="text-right">
            <span className="text-xs text-muted-foreground flex items-center gap-1 justify-end">
              <TrendingUp size={14} className="text-primary" /> Saldo projetado no plano
            </span>
            <strong className="text-lg tabular-nums">{formatBrl(comp.plannedBalance)}</strong>
          </div>
        </div>
      </section>

      <BudgetPlanDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        periodType={periodType}
        referencePeriod={referencePeriod}
        initial={currentPlan}
      />
    </div>
  );
}

function BudgetPlanDialog({
  open,
  onOpenChange,
  periodType,
  referencePeriod,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  periodType: BudgetPeriodType;
  referencePeriod: string;
  initial: BudgetPlan | null;
}) {
  const queryClient = useQueryClient();
  const [expectedIncome, setExpectedIncome] = useState("");
  const [expectedExpenses, setExpectedExpenses] = useState("");
  const [expectedDebtPayments, setExpectedDebtPayments] = useState("");
  const [plannedSavings, setPlannedSavings] = useState("");
  const [plannedGoals, setPlannedGoals] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setExpectedIncome(toInputDecimal(initial?.expected_income));
    setExpectedExpenses(toInputDecimal(initial?.expected_expenses));
    setExpectedDebtPayments(toInputDecimal(initial?.expected_debt_payments));
    setPlannedSavings(toInputDecimal(initial?.planned_savings));
    setPlannedGoals(toInputDecimal(initial?.planned_goals));
    setNotes(initial?.notes ?? "");
    setError(null);
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const parse = (v: string) =>
        v.trim() ? parseDecimalInput(v, { allowZero: true, maxDecimals: 2 }) : 0;
      const inc = parse(expectedIncome);
      const exp = parse(expectedExpenses);
      const debt = parse(expectedDebtPayments);
      const sav = parse(plannedSavings);
      const goal = parse(plannedGoals);
      if ([inc, exp, debt, sav, goal].some((x) => x === null)) {
        throw new Error("Verifique os valores informados.");
      }

      await upsertBudgetPlan({
        period_type: periodType,
        reference_period: referencePeriod,
        expected_income: inc!,
        expected_expenses: exp!,
        expected_debt_payments: debt!,
        planned_savings: sav!,
        planned_goals: goal!,
        notes: notes.trim() || null,
      });
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["budget_plans"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" onOpenAutoFocus={hydrate}>
        <DialogHeader>
          <DialogTitle>
            Orçamento {periodType === "monthly" ? "mensal" : "anual"} ({referencePeriod})
          </DialogTitle>
          <DialogDescription>
            Defina suas metas de receita, teto de despesas, dívidas, reserva e aportes em metas.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack">
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="bp-inc">Receita prevista (R$)</Label>
              <Input
                id="bp-inc"
                inputMode="decimal"
                value={expectedIncome}
                onChange={(e) => setExpectedIncome(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="bp-exp">Teto de despesas (R$)</Label>
              <Input
                id="bp-exp"
                inputMode="decimal"
                value={expectedExpenses}
                onChange={(e) => setExpectedExpenses(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="bp-debt">Pagamentos de dívidas (R$)</Label>
              <Input
                id="bp-debt"
                inputMode="decimal"
                value={expectedDebtPayments}
                onChange={(e) => setExpectedDebtPayments(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="bp-sav">Reserva planejada (R$)</Label>
              <Input
                id="bp-sav"
                inputMode="decimal"
                value={plannedSavings}
                onChange={(e) => setPlannedSavings(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>
          <div className="form-field">
            <Label htmlFor="bp-goals">Aportes em metas (R$)</Label>
            <Input
              id="bp-goals"
              inputMode="decimal"
              value={plannedGoals}
              onChange={(e) => setPlannedGoals(e.target.value)}
              placeholder="0,00"
            />
          </div>
          <div className="form-field">
            <Label htmlFor="bp-notes">Observações (opcional)</Label>
            <Textarea
              id="bp-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              maxLength={300}
            />
          </div>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Salvando..." : "Salvar orçamento"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
