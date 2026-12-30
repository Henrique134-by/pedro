import { useState, type FormEvent } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Target,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  ShieldCheck,
  Bike,
  Plane,
  GraduationCap,
  Home,
  PiggyBank,
  Sparkles,
  HandCoins,
} from "lucide-react";
import { PageHeading, SectionTitle } from "@/components/shared/page-elements";
import { ContributionsSection } from "@/components/shared/accounts-contributions";
import {
  fetchGoals,
  createGoal,
  updateGoal,
  deleteGoal,
  friendlyErrorMessage,
  type Goal,
} from "@/lib/finance-api";
import { formatMoney, parseMoneyInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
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

const GOAL_CATEGORIES = [
  { value: "reserva", label: "Reserva de emergência", icon: ShieldCheck },
  { value: "veiculo", label: "Veículo", icon: Bike },
  { value: "viagem", label: "Viagem", icon: Plane },
  { value: "casa", label: "Casa", icon: Home },
  { value: "educacao", label: "Educação", icon: GraduationCap },
  { value: "investimento", label: "Investimento", icon: PiggyBank },
  { value: "outros", label: "Outro objetivo", icon: Sparkles },
] as const;

function categoryIcon(category: string) {
  return GOAL_CATEGORIES.find((c) => c.value === category)?.icon ?? Target;
}

function categoryLabel(category: string) {
  return GOAL_CATEGORIES.find((c) => c.value === category)?.label ?? "Outro objetivo";
}

type GoalFormValues = {
  name: string;
  category: string;
  targetAmount: string;
  targetDate: string;
  notes: string;
};

const emptyForm: GoalFormValues = {
  name: "",
  category: "reserva",
  targetAmount: "",
  targetDate: "",
  notes: "",
};

function NotConfiguredNotice() {
  return (
    <div className="panel empty-panel" role="alert">
      <Target size={36} />
      <h2>Conexão com o banco pendente</h2>
      <p>
        O Meu Capital ainda não está conectado ao banco de dados seguro. Para ativar metas reais,
        preencha <strong>VITE_SUPABASE_URL</strong> e <strong>VITE_SUPABASE_ANON_KEY</strong> nos
        Secrets do aplicativo.
      </p>
    </div>
  );
}

export function GoalsPage() {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [form, setForm] = useState<GoalFormValues>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null);
  const [activeGoalId, setActiveGoalId] = useState<string | null>(null);

  const goalsQuery = useQuery({
    queryKey: ["goals"],
    queryFn: fetchGoals,
    enabled: isSupabaseConfigured,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["goals"] });
    queryClient.invalidateQueries({ queryKey: ["contributions"] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const targetAmount = parseMoneyInput(form.targetAmount);
      if (!form.name.trim()) throw new Error("Dê um nome para a meta.");
      if (targetAmount === null) throw new Error("Informe um valor-alvo maior que zero.");
      const payload = {
        name: form.name.trim(),
        category: form.category,
        target_amount: targetAmount,
        target_date: form.targetDate || null,
        notes: form.notes.trim() || null,
      };
      if (editingGoal) await updateGoal(editingGoal.id, payload);
      else await createGoal(payload);
    },
    onSuccess: () => {
      setFormOpen(false);
      setFormError(null);
      invalidate();
    },
    onError: (error: Error) => setFormError(friendlyErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteGoal(id),
    onSuccess: (_data, deletedId) => {
      if (activeGoalId === deletedId) setActiveGoalId(null);
      setDeleteTarget(null);
      setActionError(null);
      invalidate();
    },
    onError: (error: Error) => {
      setDeleteTarget(null);
      setActionError(friendlyErrorMessage(error));
    },
  });

  function openCreate() {
    setEditingGoal(null);
    setForm(emptyForm);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(goal: Goal) {
    setEditingGoal(goal);
    setForm({
      name: goal.name,
      category: goal.category,
      targetAmount: (goal.target_amount / 100).toFixed(2).replace(".", ","),
      targetDate: goal.target_date ?? "",
      notes: goal.notes ?? "",
    });
    setFormError(null);
    setFormOpen(true);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    saveMutation.mutate();
  }

  const goals = goalsQuery.data ?? [];
  const activeGoal = goals.find((g) => g.id === activeGoalId) ?? null;

  return (
    <>
      <PageHeading
        title="Metas"
        description="Transforme planos em direção. E direção em conquistas."
      >
        <Button onClick={openCreate} disabled={!isSupabaseConfigured}>
          <Plus size={17} /> Nova meta
        </Button>
      </PageHeading>

      {!isSupabaseConfigured && <NotConfiguredNotice />}

      {actionError && (
        <p className="auth-error mb-4" role="alert">
          {actionError}
        </p>
      )}

      {isSupabaseConfigured && goalsQuery.isLoading && (
        <div className="panel goals-loading" role="status" aria-live="polite">
          <Loader2 size={22} className="animate-spin" /> Carregando suas metas...
        </div>
      )}

      {isSupabaseConfigured && goalsQuery.isError && (
        <div className="panel empty-panel" role="alert">
          <Target size={34} />
          <h2>Não foi possível carregar as metas</h2>
          <p>{friendlyErrorMessage(goalsQuery.error)}</p>
          <Button variant="outline" onClick={() => goalsQuery.refetch()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {isSupabaseConfigured && !goalsQuery.isLoading && !goalsQuery.isError && goals.length === 0 && (
        <section className="panel empty-panel">
          <Target size={36} />
          <h2>Comece sua primeira meta</h2>
          <p>
            Defina um objetivo — uma reserva de emergência, uma moto nova, uma viagem — e acompanhe
            cada real reservado até a conquista.
          </p>
          <Button onClick={openCreate}>
            <Plus size={17} /> Criar primeira meta
          </Button>
        </section>
      )}

      {isSupabaseConfigured && goals.length > 0 && (
        <section className="panel goals-panel full-goals">
          <SectionTitle title="Um passo mais perto" subtitle="Suas metas reais, sempre atualizadas" />
          <div className="goal-grid">
            {goals.map((goal) => {
              const Icon = categoryIcon(goal.category);
              const progress = Math.min(
                100,
                Math.round((goal.current_amount / goal.target_amount) * 100),
              );
              const completed = goal.status === "completed";
              return (
                <div className="goal-card" key={goal.id}>
                  <div className="goal-heading">
                    <span className="goal-icon">
                      <Icon size={19} />
                    </span>
                    <span className="goal-percent">{progress}%</span>
                  </div>
                  <h3>{goal.name}</h3>
                  <p>
                    {categoryLabel(goal.category)}
                    {goal.target_date
                      ? ` · até ${goal.target_date.split("-").reverse().join("/")}`
                      : ""}
                  </p>
                  <div
                    className="progress-track"
                    role="progressbar"
                    aria-label={`${goal.name}: ${progress}% concluído`}
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div style={{ width: `${progress}%` }} />
                  </div>
                  <div className="goal-values">
                    <strong>{formatMoney(goal.current_amount)}</strong>
                    <span>de {formatMoney(goal.target_amount)}</span>
                  </div>
                  {completed && (
                    <span className="goal-completed-badge">
                      <Sparkles size={13} /> Meta concluída
                    </span>
                  )}
                  <div className="goal-actions">
                    <Button variant="outline" size="sm" onClick={() => setActiveGoalId(goal.id)}>
                      <HandCoins size={14} /> Contribuições
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(goal)}>
                      <Pencil size={14} /> Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleteTarget(goal)}
                    >
                      <Trash2 size={14} /> Excluir
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="panel-footnote">
            <HandCoins size={12} /> Contribuições reais · Nada de valores de exemplo
          </div>
        </section>
      )}

      <Dialog
        open={activeGoal !== null}
        onOpenChange={(open) => !open && setActiveGoalId(null)}
      >
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          {activeGoal && (() => {
            const progress = Math.min(
              100,
              Math.round((activeGoal.current_amount / activeGoal.target_amount) * 100),
            );
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{activeGoal.name}</DialogTitle>
                  <DialogDescription>
                    {formatMoney(activeGoal.current_amount)} de{" "}
                    {formatMoney(activeGoal.target_amount)} ({progress}%)
                    {activeGoal.status === "completed" ? " · Meta concluída!" : ""}
                  </DialogDescription>
                </DialogHeader>
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-label={`${activeGoal.name}: ${progress}% concluído`}
                  aria-valuenow={progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div style={{ width: `${progress}%` }} />
                </div>
                <ContributionsSection goalId={activeGoal.id} />
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingGoal ? "Editar meta" : "Nova meta"}</DialogTitle>
            <DialogDescription>
              {editingGoal
                ? "Ajuste os dados da sua meta. O valor atual é recalculado pelas contribuições."
                : "Defina um objetivo claro e um valor-alvo para acompanhar seu progresso."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="form-stack" noValidate>
            <div className="form-field">
              <Label htmlFor="goal-name">Nome da meta</Label>
              <Input
                id="goal-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ex.: Reserva de emergência"
                required
                maxLength={80}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="goal-category">Categoria</Label>
              <select
                id="goal-category"
                className="native-select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="goal-target">Valor-alvo (R$)</Label>
              <Input
                id="goal-target"
                inputMode="decimal"
                value={form.targetAmount}
                onChange={(e) => setForm({ ...form, targetAmount: e.target.value })}
                placeholder="1000,00"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="goal-date">Data-alvo (opcional)</Label>
              <Input
                id="goal-date"
                type="date"
                value={form.targetDate}
                onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="goal-notes">Observações (opcional)</Label>
              <Textarea
                id="goal-notes"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Detalhes, motivações, lembretes..."
                rows={2}
                maxLength={400}
              />
            </div>
            {formError && (
              <p className="auth-error" role="alert">
                {formError}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Salvando...
                  </>
                ) : editingGoal ? (
                  "Salvar alterações"
                ) : (
                  "Criar meta"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir meta?</AlertDialogTitle>
            <AlertDialogDescription>
              A meta "{deleteTarget?.name}" e todas as suas contribuições serão removidas
              permanentemente. Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter meta</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Excluindo...
                </>
              ) : (
                <>
                  <Trash2 size={15} /> Excluir
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
