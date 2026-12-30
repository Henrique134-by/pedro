import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  HandCoins,
  Loader2,
  Pencil,
  Plus,
  Receipt,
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
import {
  createDebt,
  createDebtPayment,
  deleteDebt,
  deleteDebtPayment,
  fetchDebtPayments,
  fetchDebts,
  updateDebt,
  type Debt,
  type DebtPayment,
} from "@/lib/phase4-api";
import { computeDebtMetrics } from "@/lib/personalFinance";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

function formatDateBr(iso: string | null) {
  if (!iso) return "—";
  return iso.slice(0, 10).split("-").reverse().join("/");
}

function toInputDecimal(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value) || value === 0) return "";
  return String(value).replace(".", ",");
}

export function DebtsPanel() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"active" | "paid_off" | "all">("active");
  const [debtOpen, setDebtOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [deleteDebtTarget, setDeleteDebtTarget] = useState<Debt | null>(null);
  const [paymentDebt, setPaymentDebt] = useState<Debt | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const debtsQuery = useQuery({
    queryKey: ["debts"],
    queryFn: fetchDebts,
    enabled: isSupabaseConfigured,
  });

  const paymentsQuery = useQuery({
    queryKey: ["debt_payments"],
    queryFn: () => fetchDebtPayments(),
    enabled: isSupabaseConfigured,
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });

  const debts = debtsQuery.data ?? [];
  const payments = paymentsQuery.data ?? [];
  const accounts = accountsQuery.data ?? [];

  const enrichedDebts = useMemo(() => {
    return debts.map((debt) => ({
      debt,
      metrics: computeDebtMetrics(debt, payments),
    }));
  }, [debts, payments]);

  const filteredDebts = useMemo(() => {
    if (filter === "all") return enrichedDebts;
    return enrichedDebts.filter(({ metrics }) =>
      filter === "paid_off" ? metrics.isPaidOff : !metrics.isPaidOff,
    );
  }, [enrichedDebts, filter]);

  const totals = useMemo(() => {
    let totalRemaining = 0;
    let totalPaid = 0;
    let activeCount = 0;
    for (const { metrics } of enrichedDebts) {
      totalRemaining += metrics.remainingBalance;
      totalPaid += metrics.totalPaid;
      if (!metrics.isPaidOff) activeCount += 1;
    }
    return { totalRemaining, totalPaid, activeCount };
  }, [enrichedDebts]);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDebt(id),
    onSuccess: () => {
      setDeleteDebtTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["debts"] });
      queryClient.invalidateQueries({ queryKey: ["debt_payments"] });
    },
    onError: (err: Error) => {
      setDeleteDebtTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  if (debtsQuery.isLoading || paymentsQuery.isLoading) {
    return (
      <div className="panel goals-loading" role="status">
        <Loader2 size={22} className="animate-spin" /> Carregando dívidas e parcelamentos...
      </div>
    );
  }

  if (debtsQuery.isError || paymentsQuery.isError) {
    return (
      <div className="panel empty-panel" role="alert">
        <Receipt size={34} />
        <h2>Não foi possível carregar as dívidas</h2>
        <p>{friendlyErrorMessage((debtsQuery.error ?? paymentsQuery.error) as Error)}</p>
        <Button
          variant="outline"
          onClick={() => {
            void debtsQuery.refetch();
            void paymentsQuery.refetch();
          }}
        >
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
        <div className="stat-card">
          <div className="stat-top">
            <span>Saldo devedor total</span>
            <span className="stat-icon negative">
              <Receipt size={18} />
            </span>
          </div>
          <div className="stat-value">{formatBrl(totals.totalRemaining)}</div>
          <div className="stat-bottom">
            <span className="trend-text">{totals.activeCount} ativa(s)</span>
          </div>
        </div>
        <div className="stat-card featured">
          <div className="stat-top">
            <span>Total já pago</span>
            <span className="stat-icon">
              <HandCoins size={18} />
            </span>
          </div>
          <div className="stat-value">{formatBrl(totals.totalPaid)}</div>
          <div className="stat-bottom">
            <span className="trend-text">Atualizado pelos pagamentos</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Total cadastrado</span>
            <span className="stat-icon">
              <CheckCircle2 size={18} />
            </span>
          </div>
          <div className="stat-value">{debts.length}</div>
          <div className="stat-bottom">
            <span className="trend-text">
              {debts.length - totals.activeCount} quitada(s)
            </span>
          </div>
        </div>
      </div>

      <section className="panel">
        <SectionTitle
          title="Dívidas e parcelamentos"
          subtitle="Registre pagamentos de parcelas para atualizar o saldo devedor automaticamente."
        >
          <Button
            size="sm"
            onClick={() => {
              setEditingDebt(null);
              setDebtOpen(true);
            }}
          >
            <Plus size={15} /> Nova dívida
          </Button>
        </SectionTitle>

        <div className="flex flex-wrap gap-2 mt-4">
          {(
            [
              ["active", "Ativas"],
              ["paid_off", "Quitadas"],
              ["all", "Todas"],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={filter === key ? "default" : "outline"}
              onClick={() => setFilter(key)}
            >
              {label}
            </Button>
          ))}
        </div>

        {filteredDebts.length === 0 ? (
          <div className="contributions-empty mt-4">
            <Receipt size={22} />
            <p>
              {debts.length === 0
                ? "Nenhuma dívida ou parcelamento cadastrado ainda. Adicione o primeiro para acompanhar sua quitação."
                : "Nenhum registro neste filtro."}
            </p>
          </div>
        ) : (
          <div className="space-y-3 mt-4">
            {filteredDebts.map(({ debt, metrics }) => (
              <div
                key={debt.id}
                className="rounded-xl border border-border bg-background/50 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <strong className="text-sm">{debt.name}</strong>
                      {metrics.isPaidOff && (
                        <span className="goal-completed-badge m-0">
                          <CheckCircle2 size={12} /> Quitada
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {debt.creditor ? `${debt.creditor} · ` : ""}
                      {metrics.paidCount}/{debt.total_installments} parcela(s) · Parcela:{" "}
                      {formatBrl(debt.installment_amount)}
                      {metrics.nextDueDate ? ` · Próx. venc.: ${formatDateBr(metrics.nextDueDate)}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <strong className="text-sm tabular-nums block">
                      {formatBrl(metrics.remainingBalance)}
                    </strong>
                    <span className="text-[11px] text-muted-foreground">
                      restante de {formatBrl(debt.original_amount)}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-muted-foreground mb-1">
                    <span>Pago: {formatBrl(metrics.totalPaid)}</span>
                    <span className="tabular-nums">{metrics.progressPercent}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, metrics.progressPercent))}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button size="sm" onClick={() => setPaymentDebt(debt)}>
                    <HandCoins size={14} /> Pagamentos
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingDebt(debt);
                      setDebtOpen(true);
                    }}
                  >
                    <Pencil size={14} /> Editar
                  </Button>
                  <button
                    type="button"
                    className="icon-button subtle ml-auto"
                    aria-label={`Excluir ${debt.name}`}
                    onClick={() => setDeleteDebtTarget(debt)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <DebtFormDialog open={debtOpen} onOpenChange={setDebtOpen} editing={editingDebt} />

      {paymentDebt && (
        <DebtPaymentsDialog
          debt={paymentDebt}
          payments={payments.filter((p) => p.debt_id === paymentDebt.id)}
          accounts={accounts}
          onClose={() => setPaymentDebt(null)}
        />
      )}

      <AlertDialog
        open={deleteDebtTarget !== null}
        onOpenChange={(open) => !open && setDeleteDebtTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir dívida?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteDebtTarget?.name}" e todos os pagamentos de parcelas vinculados serão
              removidos. Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteDebtTarget && deleteMutation.mutate(deleteDebtTarget.id)}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Excluindo...
                </>
              ) : (
                "Excluir"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function DebtFormDialog({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Debt | null;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [creditor, setCreditor] = useState("");
  const [originalAmount, setOriginalAmount] = useState("");
  const [totalInstallments, setTotalInstallments] = useState("1");
  const [installmentAmount, setInstallmentAmount] = useState("");
  const [firstDueDate, setFirstDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setName(editing?.name ?? "");
    setCreditor(editing?.creditor ?? "");
    setOriginalAmount(toInputDecimal(editing?.original_amount));
    setTotalInstallments(String(editing?.total_installments ?? 1));
    setInstallmentAmount(toInputDecimal(editing?.installment_amount));
    setFirstDueDate(editing?.first_due_date ?? new Date().toISOString().slice(0, 10));
    setNotes(editing?.notes ?? "");
    setError(null);
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Dê um nome para a dívida ou parcelamento.");
      const parsedTotal = parseDecimalInput(originalAmount, { maxDecimals: 2 });
      const parsedInstallments = Number.parseInt(totalInstallments, 10);
      const parsedInstallmentVal = parseDecimalInput(installmentAmount, { maxDecimals: 2 });

      if (parsedTotal === null) throw new Error("Informe um valor total maior que zero.");
      if (!Number.isFinite(parsedInstallments) || parsedInstallments < 1) {
        throw new Error("Informe pelo menos 1 parcela.");
      }
      if (parsedInstallmentVal === null) {
        throw new Error("Informe um valor de parcela maior que zero.");
      }
      if (!firstDueDate) throw new Error("Informe a data do primeiro vencimento.");

      const payload = {
        name: name.trim(),
        creditor: creditor.trim() || null,
        original_amount: parsedTotal,
        total_installments: parsedInstallments,
        installment_amount: parsedInstallmentVal,
        first_due_date: firstDueDate,
        notes: notes.trim() || null,
      };
      if (editing) await updateDebt(editing.id, payload);
      else await createDebt(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["debts"] });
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
          <DialogTitle>{editing ? "Editar dívida" : "Nova dívida ou parcelamento"}</DialogTitle>
          <DialogDescription>
            O saldo devedor é recalculado automaticamente conforme você registra pagamentos.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="debt-name">Descrição</Label>
              <Input
                id="debt-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Financiamento capacete"
                maxLength={100}
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="debt-creditor">Credor (opcional)</Label>
              <Input
                id="debt-creditor"
                value={creditor}
                onChange={(e) => setCreditor(e.target.value)}
                placeholder="Ex.: Banco, Loja"
                maxLength={80}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="debt-total">Valor total (R$)</Label>
              <Input
                id="debt-total"
                inputMode="decimal"
                value={originalAmount}
                onChange={(e) => setOriginalAmount(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="debt-count">Nº de parcelas</Label>
              <Input
                id="debt-count"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={totalInstallments}
                onChange={(e) => setTotalInstallments(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="debt-installment">Valor da parcela (R$)</Label>
              <Input
                id="debt-installment"
                inputMode="decimal"
                value={installmentAmount}
                onChange={(e) => setInstallmentAmount(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="debt-first-due">1º vencimento</Label>
              <Input
                id="debt-first-due"
                type="date"
                value={firstDueDate}
                onChange={(e) => setFirstDueDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="debt-notes">Observações (opcional)</Label>
            <Textarea
              id="debt-notes"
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
              ) : editing ? (
                "Salvar alterações"
              ) : (
                "Cadastrar dívida"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DebtPaymentsDialog({
  debt,
  payments,
  accounts,
  onClose,
}: {
  debt: Debt;
  payments: DebtPayment[];
  accounts: Array<{ id: string; name: string }>;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(toInputDecimal(debt.installment_amount));
  const [installmentNumber, setInstallmentNumber] = useState(String(payments.length + 1));
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const addMutation = useMutation({
    mutationFn: async () => {
      const parsed = parseDecimalInput(amount, { maxDecimals: 2 });
      if (parsed === null) throw new Error("Informe um valor maior que zero.");
      const parsedNum = installmentNumber.trim()
        ? Number.parseInt(installmentNumber, 10)
        : null;
      if (parsedNum !== null && (!Number.isFinite(parsedNum) || parsedNum < 1)) {
        throw new Error("Número da parcela inválido.");
      }
      await createDebtPayment({
        debt_id: debt.id,
        account_id: accountId || null,
        installment_number: parsedNum,
        amount: parsed,
        payment_date: paymentDate,
        notes: notes.trim() || null,
      });
    },
    onSuccess: () => {
      setNotes("");
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["debts"] });
      queryClient.invalidateQueries({ queryKey: ["debt_payments"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDebtPayment(id),
    onSuccess: () => {
      setDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ["debts"] });
      queryClient.invalidateQueries({ queryKey: ["debt_payments"] });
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
          <DialogTitle>Pagamentos — {debt.name}</DialogTitle>
          <DialogDescription>
            Registre parcelas pagas. O saldo devedor e o status são atualizados automaticamente.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            addMutation.mutate();
          }}
          className="form-stack"
          noValidate
        >
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="pay-amount">Valor pago (R$)</Label>
              <Input
                id="pay-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="pay-inst">Parcela nº</Label>
              <Input
                id="pay-inst"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={installmentNumber}
                onChange={(e) => setInstallmentNumber(e.target.value)}
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="pay-date">Data do pagamento</Label>
              <Input
                id="pay-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
              />
            </div>
            {accounts.length > 0 && (
              <div className="form-field">
                <Label htmlFor="pay-acc">Conta (opcional)</Label>
                <select
                  id="pay-acc"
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
            <Label htmlFor="pay-notes">Observação (opcional)</Label>
            <Input
              id="pay-notes"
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
            {addMutation.isPending ? (
              <>
                <Loader2 size={15} className="animate-spin" /> Registrando...
              </>
            ) : (
              <>
                <Plus size={15} /> Registrar pagamento
              </>
            )}
          </Button>
        </form>

        <div className="contributions-panel">
          <SectionTitle title="Histórico de pagamentos" subtitle={`${payments.length} registrado(s)`} />
          {payments.length === 0 ? (
            <div className="contributions-empty">
              <HandCoins size={20} />
              <p>Nenhum pagamento registrado ainda para esta dívida.</p>
            </div>
          ) : (
            <div className="contributions-list">
              {payments.map((p) => (
                <div className="contribution-row" key={p.id}>
                  <span className="transaction-icon income">
                    <HandCoins size={15} />
                  </span>
                  <div className="transaction-description min-w-0 flex-1">
                    <strong>
                      {formatBrl(p.amount)}
                      {p.installment_number ? ` · Parcela ${p.installment_number}` : ""}
                    </strong>
                    <span>
                      {formatDateBr(p.payment_date)}
                      {p.account_id && accountNames.get(p.account_id)
                        ? ` · ${accountNames.get(p.account_id)}`
                        : ""}
                      {p.notes ? ` · ${p.notes}` : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="icon-button subtle"
                    aria-label={`Excluir pagamento de ${formatBrl(p.amount)}`}
                    onClick={() => setDeleteId(p.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir pagamento?</AlertDialogTitle>
              <AlertDialogDescription>
                O saldo devedor será recalculado automaticamente. Essa ação não pode ser desfeita.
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
