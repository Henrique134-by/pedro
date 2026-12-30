import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  HandCoins,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  Target,
  Trash2,
} from "lucide-react";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { fetchAccounts, friendlyErrorMessage } from "@/lib/finance-api";
import { fetchTransactions } from "@/lib/phase4-api";
import {
  createFinancialGoal,
  createFinancialGoalContribution,
  deleteFinancialGoal,
  deleteFinancialGoalContribution,
  fetchFinancialGoalContributions,
  fetchFinancialGoals,
  updateFinancialGoal,
  type FinancialGoal,
  type FinancialGoalContribution,
} from "@/lib/phase6-api";
import {
  computeGoalProgress,
  estimateEmergencyReserve,
  type FinancialGoalPriority,
  type FinancialGoalStatus,
  type FinancialGoalType,
  type GoalEntryType,
} from "@/lib/financialPlanning";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

const GOAL_TYPE_LABELS: Record<FinancialGoalType, string> = {
  savings: "Economia",
  emergency_reserve: "Reserva de emergência",
  purchase: "Compra / Aquisição",
  life_project: "Projeto pessoal",
  investment: "Investimento",
  other: "Outro",
};

const PRIORITY_LABELS: Record<FinancialGoalPriority, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
};

const STATUS_LABELS: Record<FinancialGoalStatus, string> = {
  in_progress: "Em andamento",
  paused: "Pausada",
  completed: "Concluída",
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatDateBr(iso: string | null) {
  if (!iso) return "—";
  return iso.slice(0, 10).split("-").reverse().join("/");
}

function toInputDecimal(v: number | null | undefined) {
  if (v == null || !Number.isFinite(v) || v === 0) return "";
  return String(v).replace(".", ",");
}

export function PlanningGoalsPanel() {
  const queryClient = useQueryClient();
  const [goalOpen, setGoalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoal | null>(null);
  const [prefillGoal, setPrefillGoal] = useState<{
    name: string;
    goalType: FinancialGoalType;
    targetAmount: number;
  } | null>(null);
  const [deleteGoalTarget, setDeleteGoalTarget] = useState<FinancialGoal | null>(null);
  const [contribGoal, setContribGoal] = useState<FinancialGoal | null>(null);
  const [reserveOpen, setReserveOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const goalsQuery = useQuery({
    queryKey: ["financial_goals"],
    queryFn: fetchFinancialGoals,
    enabled: isSupabaseConfigured,
  });

  const contributionsQuery = useQuery({
    queryKey: ["financial_goal_contributions"],
    queryFn: () => fetchFinancialGoalContributions(),
    enabled: isSupabaseConfigured,
  });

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

  const goals = goalsQuery.data ?? [];
  const contributions = contributionsQuery.data ?? [];
  const accounts = accountsQuery.data ?? [];

  // Média mensal real de despesas pessoais pagas (sem inventar valores)
  const averageMonthlyExpense = useMemo(() => {
    const txs = (transactionsQuery.data ?? []).filter(
      (t) => t.scope === "personal" && t.type === "expense" && t.status === "paid",
    );
    if (txs.length === 0) return 0;
    const months = new Set(txs.map((t) => t.due_date.slice(0, 7)));
    const total = txs.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    return months.size > 0 ? Math.round((total / months.size) * 100) / 100 : 0;
  }, [transactionsQuery.data]);

  const totals = useMemo(() => {
    let totalReserved = 0;
    let totalTarget = 0;
    let completedCount = 0;
    for (const g of goals) {
      totalReserved += g.current_amount;
      totalTarget += g.target_amount;
      if (g.current_amount >= g.target_amount || g.status === "completed") completedCount += 1;
    }
    return { totalReserved, totalTarget, completedCount };
  }, [goals]);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFinancialGoal(id),
    onSuccess: () => {
      setDeleteGoalTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["financial_goals"] });
      queryClient.invalidateQueries({ queryKey: ["financial_goal_contributions"] });
    },
    onError: (err: Error) => {
      setDeleteGoalTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  if (goalsQuery.isLoading) {
    return (
      <div className="panel goals-loading" role="status">
        <Loader2 size={22} className="animate-spin" /> Carregando metas e reservas...
      </div>
    );
  }

  if (goalsQuery.isError) {
    return (
      <div className="panel empty-panel" role="alert">
        <Target size={34} />
        <h2>Não foi possível carregar as metas</h2>
        <p>{friendlyErrorMessage(goalsQuery.error as Error)}</p>
        <p className="form-hint">
          Se as tabelas da Fase 6 ainda não foram criadas, execute{" "}
          <strong>supabase/migrations/005_phase6_financial_planning.sql</strong> no SQL Editor do
          Supabase.
        </p>
        <Button variant="outline" onClick={() => goalsQuery.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {actionError && (
        <p className="auth-error" role="alert">
          {actionError}
        </p>
      )}

      <div className="three-stats">
        <div className="stat-card featured">
          <div className="stat-top">
            <span>Total efetivamente reservado</span>
            <span className="stat-icon">
              <HandCoins size={18} />
            </span>
          </div>
          <div className="stat-value">{formatBrl(totals.totalReserved)}</div>
          <div className="stat-bottom">
            <span className="trend-text">Depósitos reais − retiradas</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Soma dos objetivos</span>
            <span className="stat-icon">
              <Target size={18} />
            </span>
          </div>
          <div className="stat-value">{formatBrl(totals.totalTarget)}</div>
          <div className="stat-bottom">
            <span className="trend-text">{goals.length} meta(s) cadastrada(s)</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Metas concluídas</span>
            <span className="stat-icon">
              <CheckCircle2 size={18} />
            </span>
          </div>
          <div className="stat-value">{totals.completedCount}</div>
          <div className="stat-bottom">
            <span className="trend-text">Concluída apenas ao atingir o alvo</span>
          </div>
        </div>
      </div>

      <section className="panel">
        <SectionTitle
          title="Metas e reservas"
          subtitle="Aportes em metas não são despesas comuns — representam dinheiro reservado."
        >
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setReserveOpen(true)}>
              <ShieldCheck size={14} /> Calculadora de reserva
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditingGoal(null);
                setPrefillGoal(null);
                setGoalOpen(true);
              }}
            >
              <Plus size={14} /> Nova meta
            </Button>
          </div>
        </SectionTitle>

        {goals.length === 0 ? (
          <div className="contributions-empty mt-4">
            <Target size={22} />
            <p>
              Nenhuma meta cadastrada ainda. Crie seu primeiro objetivo livre ou use a calculadora
              de reserva de emergência.
            </p>
          </div>
        ) : (
          <div className="space-y-3 mt-4">
            {goals.map((goal) => {
              const progress = computeGoalProgress({
                targetAmount: goal.target_amount,
                currentAmount: goal.current_amount,
                monthlyTarget: goal.monthly_target,
                todayIso: todayIso(),
              });
              return (
                <div
                  key={goal.id}
                  className="rounded-xl border border-border bg-background/50 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm">{goal.name}</strong>
                        <span className="text-[11px] text-muted-foreground">
                          {GOAL_TYPE_LABELS[goal.goal_type]}
                          {goal.category ? ` · ${goal.category}` : ""}
                        </span>
                        <span className="text-[11px] text-primary font-medium">
                          {PRIORITY_LABELS[goal.priority]}
                        </span>
                        {progress.isCompleted && (
                          <span className="goal-completed-badge m-0">
                            <CheckCircle2 size={12} /> Concluída
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Status: {STATUS_LABELS[goal.status]}
                        {goal.monthly_target > 0
                          ? ` · Aporte mensal: ${formatBrl(goal.monthly_target)}`
                          : ""}
                        {progress.estimatedCompletionMonth
                          ? ` · Previsão: ${progress.estimatedCompletionMonth.split("-").reverse().join("/")}`
                          : ""}
                        {goal.target_date ? ` · Prazo desejado: ${formatDateBr(goal.target_date)}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <strong className="text-sm text-primary tabular-nums block">
                        {formatBrl(progress.currentAmount)}
                      </strong>
                      <span className="text-[11px] text-muted-foreground">
                        de {formatBrl(progress.targetAmount)}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-muted-foreground mb-1">
                      <span>Falta: {formatBrl(progress.remainingAmount)}</span>
                      <span className="tabular-nums">{progress.progressPercent}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, progress.progressPercent))}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button size="sm" onClick={() => setContribGoal(goal)}>
                      <HandCoins size={14} /> Depósitos e retiradas
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingGoal(goal);
                        setPrefillGoal(null);
                        setGoalOpen(true);
                      }}
                    >
                      <Pencil size={14} /> Editar
                    </Button>
                    <button
                      type="button"
                      className="icon-button subtle ml-auto"
                      aria-label={`Excluir ${goal.name}`}
                      onClick={() => setDeleteGoalTarget(goal)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <GoalFormDialog
        open={goalOpen}
        onOpenChange={setGoalOpen}
        editing={editingGoal}
        prefill={prefillGoal}
      />

      {contribGoal && (
        <GoalContributionsDialog
          goal={contribGoal}
          contributions={contributions.filter((c) => c.goal_id === contribGoal.id)}
          accounts={accounts}
          onClose={() => setContribGoal(null)}
        />
      )}

      <EmergencyReserveDialog
        open={reserveOpen}
        onOpenChange={setReserveOpen}
        averageMonthlyExpense={averageMonthlyExpense}
        onCreateGoal={(targetAmount, months) => {
          setReserveOpen(false);
          setEditingGoal(null);
          setPrefillGoal({
            name: `Reserva de emergência (${months} meses)`,
            goalType: "emergency_reserve",
            targetAmount,
          });
          setGoalOpen(true);
        }}
      />

      <AlertDialog
        open={deleteGoalTarget !== null}
        onOpenChange={(open) => !open && setDeleteGoalTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir meta?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteGoalTarget?.name}" e todos os seus depósitos/retiradas serão removidos. Essa
              ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteGoalTarget && deleteMutation.mutate(deleteGoalTarget.id)}
            >
              {deleteMutation.isPending ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function GoalFormDialog({
  open,
  onOpenChange,
  editing,
  prefill,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: FinancialGoal | null;
  prefill: { name: string; goalType: FinancialGoalType; targetAmount: number } | null;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [goalType, setGoalType] = useState<FinancialGoalType>("savings");
  const [targetAmount, setTargetAmount] = useState("");
  const [monthlyTarget, setMonthlyTarget] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [priority, setPriority] = useState<FinancialGoalPriority>("medium");
  const [status, setStatus] = useState<FinancialGoalStatus>("in_progress");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setName(editing?.name ?? prefill?.name ?? "");
    setCategory(editing?.category ?? "");
    setGoalType(editing?.goal_type ?? prefill?.goalType ?? "savings");
    setTargetAmount(toInputDecimal(editing?.target_amount ?? prefill?.targetAmount));
    setMonthlyTarget(toInputDecimal(editing?.monthly_target));
    setTargetDate(editing?.target_date ?? "");
    setPriority(editing?.priority ?? "medium");
    setStatus(editing?.status ?? "in_progress");
    setNotes(editing?.notes ?? "");
    setError(null);
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Informe o nome da meta.");
      const parsedTarget = parseDecimalInput(targetAmount, { maxDecimals: 2 });
      if (parsedTarget === null) throw new Error("Informe um valor alvo maior que zero.");
      const parsedMonthly = monthlyTarget.trim()
        ? parseDecimalInput(monthlyTarget, { allowZero: true, maxDecimals: 2 })
        : 0;
      if (parsedMonthly === null) throw new Error("Aporte mensal inválido.");

      const payload = {
        name: name.trim(),
        category: category.trim(),
        goal_type: goalType,
        target_amount: parsedTarget,
        monthly_target: parsedMonthly,
        target_date: targetDate || null,
        priority,
        status: status === "completed" ? "in_progress" : status, // trigger só conclui com dinheiro real
        notes: notes.trim() || null,
      };
      if (editing) await updateFinancialGoal(editing.id, payload);
      else await createFinancialGoal(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["financial_goals"] });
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
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto" onOpenAutoFocus={hydrate}>
        <DialogHeader>
          <DialogTitle>{editing ? "Editar meta" : "Nova meta financeira"}</DialogTitle>
          <DialogDescription>
            Defina seu objetivo livremente. A meta só é concluída quando o valor reservado atingir
            ou superar o alvo.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-field">
            <Label htmlFor="fg-name">Nome da meta</Label>
            <Input
              id="fg-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Reserva de emergência, Viagem, Troca de equipamento"
              maxLength={100}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="fg-type">Tipo</Label>
              <select
                id="fg-type"
                className="native-select"
                value={goalType}
                onChange={(e) => setGoalType(e.target.value as FinancialGoalType)}
              >
                {Object.entries(GOAL_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="fg-cat">Categoria livre (opcional)</Label>
              <Input
                id="fg-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Ex.: Segurança, Lazer"
                maxLength={50}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="fg-target">Valor alvo (R$)</Label>
              <Input
                id="fg-target"
                inputMode="decimal"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="fg-monthly">Aporte mensal planejado (R$)</Label>
              <Input
                id="fg-monthly"
                inputMode="decimal"
                value={monthlyTarget}
                onChange={(e) => setMonthlyTarget(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="fg-prio">Prioridade</Label>
              <select
                id="fg-prio"
                className="native-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as FinancialGoalPriority)}
              >
                <option value="high">Alta</option>
                <option value="medium">Média</option>
                <option value="low">Baixa</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="fg-date">Prazo desejado (opcional)</Label>
              <Input
                id="fg-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </div>
          </div>

          {editing && editing.status !== "completed" && (
            <div className="form-field">
              <Label htmlFor="fg-status">Situação</Label>
              <select
                id="fg-status"
                className="native-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as FinancialGoalStatus)}
              >
                <option value="in_progress">Em andamento</option>
                <option value="paused">Pausada</option>
              </select>
            </div>
          )}

          <div className="form-field">
            <Label htmlFor="fg-notes">Observações (opcional)</Label>
            <Textarea
              id="fg-notes"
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
              {mutation.isPending ? "Salvando..." : editing ? "Salvar meta" : "Criar meta"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GoalContributionsDialog({
  goal,
  contributions,
  accounts,
  onClose,
}: {
  goal: FinancialGoal;
  contributions: FinancialGoalContribution[];
  accounts: Array<{ id: string; name: string }>;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [entryType, setEntryType] = useState<GoalEntryType>("deposit");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso);
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const addMutation = useMutation({
    mutationFn: async () => {
      const parsed = parseDecimalInput(amount, { maxDecimals: 2 });
      if (parsed === null) throw new Error("Informe um valor maior que zero.");
      if (!date) throw new Error("Informe a data.");
      await createFinancialGoalContribution({
        goal_id: goal.id,
        account_id: accountId || null,
        entry_type: entryType,
        amount: parsed,
        contribution_date: date,
        notes: notes.trim() || null,
      });
    },
    onSuccess: () => {
      setAmount("");
      setNotes("");
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["financial_goals"] });
      queryClient.invalidateQueries({ queryKey: ["financial_goal_contributions"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFinancialGoalContribution(id),
    onSuccess: () => {
      setDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ["financial_goals"] });
      queryClient.invalidateQueries({ queryKey: ["financial_goal_contributions"] });
    },
    onError: (err: Error) => {
      setDeleteId(null);
      setError(friendlyErrorMessage(err));
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Movimentações — {goal.name}</DialogTitle>
          <DialogDescription>
            Depósitos somam e retiradas subtraem do valor reservado automaticamente.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            addMutation.mutate();
          }}
          className="form-stack"
        >
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="fgc-type">Tipo</Label>
              <select
                id="fgc-type"
                className="native-select"
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as GoalEntryType)}
              >
                <option value="deposit">Depósito (+)</option>
                <option value="withdrawal">Retirada (−)</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="fgc-amount">Valor (R$)</Label>
              <Input
                id="fgc-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="fgc-date">Data</Label>
              <Input
                id="fgc-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            {accounts.length > 0 && (
              <div className="form-field">
                <Label htmlFor="fgc-acc">Conta (opcional)</Label>
                <select
                  id="fgc-acc"
                  className="native-select"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  <option value="">Sem conta vinculada</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="form-field">
            <Label htmlFor="fgc-notes">Observação (opcional)</Label>
            <Input
              id="fgc-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={200}
            />
          </div>

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" disabled={addMutation.isPending}>
            {addMutation.isPending
              ? "Registrando..."
              : entryType === "deposit"
                ? "Registrar depósito"
                : "Registrar retirada"}
          </Button>
        </form>

        <div className="contributions-panel">
          <SectionTitle title="Histórico" subtitle={`${contributions.length} registro(s)`} />
          {contributions.length === 0 ? (
            <div className="contributions-empty">
              <HandCoins size={20} />
              <p>Nenhum depósito ou retirada registrado ainda.</p>
            </div>
          ) : (
            <div className="contributions-list">
              {contributions.map((c) => {
                const isWithdrawal = c.entry_type === "withdrawal";
                return (
                  <div className="contribution-row" key={c.id}>
                    <span className={`transaction-icon ${isWithdrawal ? "expense" : "income"}`}>
                      {isWithdrawal ? <ArrowUpRight size={15} /> : <ArrowDownLeft size={15} />}
                    </span>
                    <div className="transaction-description min-w-0 flex-1">
                      <strong>
                        {isWithdrawal ? "− " : "+ "}
                        {formatBrl(c.amount)}
                      </strong>
                      <span>
                        {formatDateBr(c.contribution_date)}
                        {c.account_id && accountNames.get(c.account_id)
                          ? ` · ${accountNames.get(c.account_id)}`
                          : ""}
                        {c.notes ? ` · ${c.notes}` : ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="icon-button subtle"
                      aria-label="Excluir movimentação"
                      onClick={() => setDeleteId(c.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir movimentação?</AlertDialogTitle>
              <AlertDialogDescription>
                O valor reservado e o status da meta serão recalculados automaticamente.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Manter</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive/90"
                onClick={() => deleteId && deleteMutation.mutate(deleteId)}
              >
                {deleteMutation.isPending ? "Excluindo..." : "Excluir"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

function EmergencyReserveDialog({
  open,
  onOpenChange,
  averageMonthlyExpense,
  onCreateGoal,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  averageMonthlyExpense: number;
  onCreateGoal: (targetAmount: number, months: number) => void;
}) {
  const [monthlyExpense, setMonthlyExpense] = useState("");
  const [months, setMonths] = useState("6");

  function hydrate() {
    setMonthlyExpense(toInputDecimal(averageMonthlyExpense));
    setMonths("6");
  }

  const parsedExpense = parseDecimalInput(monthlyExpense, { maxDecimals: 2 }) ?? 0;
  const parsedMonths = Number.parseInt(months, 10) || 0;
  const estimate = estimateEmergencyReserve({
    averageMonthlyExpense: parsedExpense,
    coverageMonths: parsedMonths,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onOpenAutoFocus={hydrate}>
        <DialogHeader>
          <DialogTitle>Calculadora de reserva de emergência</DialogTitle>
          <DialogDescription>
            Multiplica sua despesa média mensal pelos meses de cobertura desejados.
          </DialogDescription>
        </DialogHeader>
        <div className="form-stack">
          <div className="form-field">
            <Label htmlFor="er-exp">Despesa média mensal (R$)</Label>
            <Input
              id="er-exp"
              inputMode="decimal"
              value={monthlyExpense}
              onChange={(e) => setMonthlyExpense(e.target.value)}
              placeholder="Informe sua média real"
            />
            {averageMonthlyExpense > 0 ? (
              <p className="form-hint">
                Sugerido a partir das suas despesas pessoais pagas: {formatBrl(averageMonthlyExpense)}
                /mês.
              </p>
            ) : (
              <p className="form-hint">
                Sem despesas pessoais pagas registradas ainda — informe seu custo mensal manualmente.
              </p>
            )}
          </div>
          <div className="form-field">
            <Label htmlFor="er-months">Meses de cobertura</Label>
            <select
              id="er-months"
              className="native-select"
              value={months}
              onChange={(e) => setMonths(e.target.value)}
            >
              <option value="3">3 meses</option>
              <option value="6">6 meses</option>
              <option value="9">9 meses</option>
              <option value="12">12 meses</option>
            </select>
          </div>
          <div className="rounded-xl border border-border bg-background/60 p-4 text-center">
            <span className="text-xs text-muted-foreground block">Reserva recomendada</span>
            <strong className="text-2xl text-primary tabular-nums">
              {estimate !== null ? formatBrl(estimate) : "—"}
            </strong>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          <Button
            disabled={estimate === null}
            onClick={() => estimate !== null && onCreateGoal(estimate, parsedMonths)}
          >
            Criar meta de reserva
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
