import { useState, type FormEvent } from "react";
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
  fetchMonthlyPlans,
  upsertMonthlyPlan,
  type MonthlyPlan,
} from "@/lib/phase4-api";
import { computeMonthlyPlanComparison } from "@/lib/personalFinance";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

function toInputDecimal(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value) || value === 0) return "";
  return String(value).replace(".", ",");
}

function formatMonthLabel(monthStr: string): string {
  const [y, m] = monthStr.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, 15)));
}

export function MonthlyPlanPanel({
  selectedMonth,
  realIncome,
  realExpenses,
  realGoalContributions,
}: {
  selectedMonth: string;
  realIncome: number;
  realExpenses: number;
  realGoalContributions: number;
}) {
  const [editOpen, setEditOpen] = useState(false);

  const plansQuery = useQuery({
    queryKey: ["monthly_plans"],
    queryFn: fetchMonthlyPlans,
    enabled: isSupabaseConfigured,
  });

  const plan = (plansQuery.data ?? []).find((p) => p.reference_month === selectedMonth) ?? null;

  const comparison = computeMonthlyPlanComparison({
    plan,
    realIncome,
    realExpenses,
    realGoalContributions,
  });

  if (plansQuery.isLoading) {
    return (
      <div className="panel goals-loading" role="status">
        <Loader2 size={22} className="animate-spin" /> Carregando planejamento mensal...
      </div>
    );
  }

  if (plansQuery.isError) {
    return (
      <div className="panel empty-panel" role="alert">
        <Target size={34} />
        <h2>Não foi possível carregar o planejamento</h2>
        <p>{friendlyErrorMessage(plansQuery.error as Error)}</p>
        <Button variant="outline" onClick={() => plansQuery.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  const incomePct =
    comparison.plannedIncome > 0
      ? Math.min(100, Math.round((comparison.realIncome / comparison.plannedIncome) * 100))
      : 0;
  const expensePct =
    comparison.plannedExpenses > 0
      ? Math.min(100, Math.round((comparison.realExpenses / comparison.plannedExpenses) * 100))
      : 0;
  const goalsPct =
    comparison.plannedGoals > 0
      ? Math.min(
          100,
          Math.round((comparison.realGoalContributions / comparison.plannedGoals) * 100),
        )
      : 0;

  return (
    <div className="space-y-5">
      <section className="panel">
        <SectionTitle
          title={`Planejamento de ${formatMonthLabel(selectedMonth)}`}
          subtitle="Previsto vs. realizado — aportes em metas ficam separados de despesas comuns."
        >
          <Button size="sm" onClick={() => setEditOpen(true)}>
            <Pencil size={14} /> {plan ? "Editar plano" : "Definir plano"}
          </Button>
        </SectionTitle>

        {!plan && (
          <div className="contributions-empty mt-4">
            <Target size={22} />
            <p>
              Você ainda não definiu metas de orçamento para {formatMonthLabel(selectedMonth)}.
              Clique em <strong>Definir plano</strong> para comparar previsto vs. realizado.
            </p>
          </div>
        )}

        <div className="two-columns mt-4">
          <div className="rounded-xl border border-border bg-background/50 p-4 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Receitas</span>
              <strong className="tabular-nums text-primary">
                {formatBrl(comparison.realIncome)} / {formatBrl(comparison.plannedIncome)}
              </strong>
            </div>
            <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${incomePct}%` }} />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {comparison.incomeVariance >= 0
                ? `${formatBrl(comparison.incomeVariance)} acima do previsto`
                : `Faltam ${formatBrl(Math.abs(comparison.incomeVariance))} para a meta de receita`}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-background/50 p-4 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Despesas</span>
              <strong className="tabular-nums">
                {formatBrl(comparison.realExpenses)} / {formatBrl(comparison.plannedExpenses)}
              </strong>
            </div>
            <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
              <div
                className={`h-full transition-all ${
                  comparison.expensesRemaining < 0 ? "bg-destructive" : "bg-primary"
                }`}
                style={{ width: `${expensePct}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {comparison.expensesRemaining >= 0
                ? `Folga de ${formatBrl(comparison.expensesRemaining)} no orçamento`
                : `Acima do teto em ${formatBrl(Math.abs(comparison.expensesRemaining))}`}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-background/50 p-4 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Aportes em metas</span>
              <strong className="tabular-nums text-primary">
                {formatBrl(comparison.realGoalContributions)} / {formatBrl(comparison.plannedGoals)}
              </strong>
            </div>
            <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${goalsPct}%` }} />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {comparison.goalsRemaining > 0
                ? `Restam ${formatBrl(comparison.goalsRemaining)} para atingir o aporte planejado`
                : "Meta de aportes do mês concluída"}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-background/50 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Resultado líquido após metas</span>
              <TrendingUp size={15} className="text-primary" />
            </div>
            <strong
              className={`text-xl tabular-nums block ${
                comparison.realNetAfterGoals < 0 ? "text-destructive" : "text-primary"
              }`}
            >
              {formatBrl(comparison.realNetAfterGoals)}
            </strong>
            <p className="text-[11px] text-muted-foreground">
              Reserva planejada: {formatBrl(comparison.plannedSavings)} · Sobra livre prevista:{" "}
              {formatBrl(comparison.plannedFreeBalance)}
            </p>
          </div>
        </div>
      </section>

      <PlanDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        selectedMonth={selectedMonth}
        initial={plan}
      />
    </div>
  );
}

function PlanDialog({
  open,
  onOpenChange,
  selectedMonth,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedMonth: string;
  initial: MonthlyPlan | null;
}) {
  const queryClient = useQueryClient();
  const [expectedIncome, setExpectedIncome] = useState("");
  const [expectedExpenses, setExpectedExpenses] = useState("");
  const [plannedSavings, setPlannedSavings] = useState("");
  const [plannedGoals, setPlannedGoals] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setExpectedIncome(toInputDecimal(initial?.expected_income));
    setExpectedExpenses(toInputDecimal(initial?.expected_expenses));
    setPlannedSavings(toInputDecimal(initial?.planned_savings));
    setPlannedGoals(toInputDecimal(initial?.planned_goals));
    setNotes(initial?.notes ?? "");
    setError(null);
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const inc = expectedIncome.trim()
        ? parseDecimalInput(expectedIncome, { allowZero: true, maxDecimals: 2 })
        : 0;
      const exp = expectedExpenses.trim()
        ? parseDecimalInput(expectedExpenses, { allowZero: true, maxDecimals: 2 })
        : 0;
      const sav = plannedSavings.trim()
        ? parseDecimalInput(plannedSavings, { allowZero: true, maxDecimals: 2 })
        : 0;
      const goa = plannedGoals.trim()
        ? parseDecimalInput(plannedGoals, { allowZero: true, maxDecimals: 2 })
        : 0;

      if (inc === null || exp === null || sav === null || goa === null) {
        throw new Error("Verifique os valores informados.");
      }

      await upsertMonthlyPlan({
        reference_month: selectedMonth,
        expected_income: inc,
        expected_expenses: exp,
        planned_savings: sav,
        planned_goals: goa,
        notes: notes.trim() || null,
      });
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["monthly_plans"] });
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
          <DialogTitle>Plano de {formatMonthLabel(selectedMonth)}</DialogTitle>
          <DialogDescription>
            Defina suas previsões para acompanhar o realizado em tempo real.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="plan-income">Receita prevista (R$)</Label>
              <Input
                id="plan-income"
                inputMode="decimal"
                value={expectedIncome}
                onChange={(e) => setExpectedIncome(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="plan-expenses">Teto de despesas (R$)</Label>
              <Input
                id="plan-expenses"
                inputMode="decimal"
                value={expectedExpenses}
                onChange={(e) => setExpectedExpenses(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="plan-savings">Reserva planejada (R$)</Label>
              <Input
                id="plan-savings"
                inputMode="decimal"
                value={plannedSavings}
                onChange={(e) => setPlannedSavings(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="plan-goals">Aportes em metas (R$)</Label>
              <Input
                id="plan-goals"
                inputMode="decimal"
                value={plannedGoals}
                onChange={(e) => setPlannedGoals(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>
          <div className="form-field">
            <Label htmlFor="plan-notes">Observações (opcional)</Label>
            <Textarea
              id="plan-notes"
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
              {mutation.isPending ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Salvando...
                </>
              ) : (
                "Salvar plano"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
