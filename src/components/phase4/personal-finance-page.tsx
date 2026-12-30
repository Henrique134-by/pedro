import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Check,
  Landmark,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Tag,
  Target,
  Trash2,
  Wallet,
} from "lucide-react";
import { PageHeading, SectionTitle } from "@/components/shared/page-elements";
import { TransfersPanel } from "@/components/phase4/transfers-panel";
import { DebtsPanel } from "@/components/phase4/debts-panel";
import { MonthlyPlanPanel } from "@/components/phase4/monthly-plan-panel";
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
import {
  fetchAccounts,
  fetchContributions,
  friendlyErrorMessage,
} from "@/lib/finance-api";
import {
  createCategory,
  createTransaction,
  deleteTransaction,
  fetchCategories,
  fetchEmploymentEntries,
  fetchTransactions,
  updateTransaction,
  type Category,
  type Transaction,
} from "@/lib/phase4-api";
import {
  fetchDeliveryPlatformEntries,
  fetchDeliveryShifts,
} from "@/lib/ops-api";
import { computeTrueProfitMetrics } from "@/lib/deliveryMetrics";
import {
  computeAccountBalances,
  computeCommittedVsAvailable,
  computeConsolidatedView,
  isTransactionOverdue,
  type FinanceScope,
  type TransactionStatus,
  type TransactionType,
} from "@/lib/personalFinance";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

type ActiveTab = "transactions" | "transfers" | "debts" | "plan";
type ViewScope = "personal" | "professional" | "consolidated";

const STATUS_LABELS: Record<TransactionStatus, string> = {
  expected: "Previsto",
  paid: "Pago",
  overdue: "Atrasado",
};

function currentMonthIso() {
  return new Date().toISOString().slice(0, 7);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatDateBr(iso: string) {
  return iso.slice(0, 10).split("-").reverse().join("/");
}

function toInputDecimal(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value) || value === 0) return "";
  return String(value).replace(".", ",");
}

export function PersonalFinancePage() {
  const queryClient = useQueryClient();
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIso);
  const [viewScope, setViewScope] = useState<ViewScope>("personal");
  const [activeTab, setActiveTab] = useState<ActiveTab>("transactions");

  const [txOpen, setTxOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<Transaction | null>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const today = todayIso();

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });

  const transactionsQuery = useQuery({
    queryKey: ["transactions"],
    queryFn: fetchTransactions,
    enabled: isSupabaseConfigured,
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: fetchCategories,
    enabled: isSupabaseConfigured,
  });

  const employmentEntriesQuery = useQuery({
    queryKey: ["employment_entries", selectedMonth],
    queryFn: () => fetchEmploymentEntries(selectedMonth),
    enabled: isSupabaseConfigured,
  });

  const contributionsQuery = useQuery({
    queryKey: ["contributions"],
    queryFn: () => fetchContributions(),
    enabled: isSupabaseConfigured,
  });

  // Phase 3 optional reads so Personal Finance stays resilient if Phase 3 SQL isn't created yet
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

  const accounts = accountsQuery.data ?? [];
  const allTransactions = transactionsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const monthEmployment = employmentEntriesQuery.data ?? [];
  const monthGoalContributionsReais = useMemo(() => {
    const items = contributionsQuery.data ?? [];
    const sumCentavos = items
      .filter((c) => c.contribution_date.slice(0, 7) === selectedMonth)
      .reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
    return sumCentavos / 100;
  }, [contributionsQuery.data, selectedMonth]);

  const monthDeliveryTotals = useMemo(() => {
    const shifts = (shiftsQuery.data ?? []).filter(
      (s) => s.shift_date.slice(0, 7) === selectedMonth,
    );
    const shiftIds = new Set(shifts.map((s) => s.id));
    const entries = (deliveryEntriesQuery.data ?? []).filter((e) => shiftIds.has(e.shift_id));
    return computeTrueProfitMetrics(shifts, entries).totals;
  }, [shiftsQuery.data, deliveryEntriesQuery.data, selectedMonth]);

  const balances = useMemo(() => computeAccountBalances(accounts), [accounts]);

  const monthTransactions = useMemo(
    () => allTransactions.filter((t) => t.due_date.slice(0, 7) === selectedMonth),
    [allTransactions, selectedMonth],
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

  const professionalTxMetrics = useMemo(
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
        professionalIncome: professionalTxMetrics.receivedIncome + monthDeliveryTotals.grossRevenue,
        professionalExpenses:
          professionalTxMetrics.paidExpenses + monthDeliveryTotals.operatingCosts,
        goalContributionsReais: monthGoalContributionsReais,
      }),
    [personalMetrics, professionalTxMetrics, monthDeliveryTotals, monthGoalContributionsReais],
  );

  const displayedMetrics = useMemo(() => {
    if (viewScope === "personal") return personalMetrics;
    if (viewScope === "professional") {
      return {
        expectedIncome:
          professionalTxMetrics.expectedIncome + monthDeliveryTotals.grossRevenue,
        receivedIncome:
          professionalTxMetrics.receivedIncome + monthDeliveryTotals.receivedAmount,
        pendingIncome:
          professionalTxMetrics.pendingIncome + monthDeliveryTotals.pendingAmount,
        expectedExpenses:
          professionalTxMetrics.expectedExpenses + monthDeliveryTotals.operatingCosts,
        paidExpenses:
          professionalTxMetrics.paidExpenses + monthDeliveryTotals.operatingCosts,
        pendingExpenses: professionalTxMetrics.pendingExpenses,
        overdueExpenses: professionalTxMetrics.overdueExpenses,
        overdueCount: professionalTxMetrics.overdueCount,
        committedAmount: professionalTxMetrics.committedAmount,
        realizedNet:
          professionalTxMetrics.receivedIncome +
          monthDeliveryTotals.receivedAmount -
          (professionalTxMetrics.paidExpenses + monthDeliveryTotals.operatingCosts),
        availableAmount:
          professionalTxMetrics.availableAmount + monthDeliveryTotals.operatingProfit,
      };
    }
    return {
      expectedIncome:
        personalMetrics.expectedIncome +
        professionalTxMetrics.expectedIncome +
        monthDeliveryTotals.grossRevenue,
      receivedIncome: consolidated.consolidated.income,
      pendingIncome:
        personalMetrics.pendingIncome +
        professionalTxMetrics.pendingIncome +
        monthDeliveryTotals.pendingAmount,
      expectedExpenses:
        personalMetrics.expectedExpenses +
        professionalTxMetrics.expectedExpenses +
        monthDeliveryTotals.operatingCosts,
      paidExpenses: consolidated.consolidated.expenses,
      pendingExpenses: personalMetrics.pendingExpenses + professionalTxMetrics.pendingExpenses,
      overdueExpenses: personalMetrics.overdueExpenses + professionalTxMetrics.overdueExpenses,
      overdueCount: personalMetrics.overdueCount + professionalTxMetrics.overdueCount,
      committedAmount: personalMetrics.committedAmount + professionalTxMetrics.committedAmount,
      realizedNet: consolidated.consolidated.net,
      availableAmount:
        consolidated.consolidated.net -
        (personalMetrics.committedAmount + professionalTxMetrics.committedAmount),
    };
  }, [viewScope, personalMetrics, professionalTxMetrics, monthDeliveryTotals, consolidated]);

  const visibleTransactions = useMemo(() => {
    if (viewScope === "consolidated") return monthTransactions;
    return monthTransactions.filter((t) => t.scope === viewScope);
  }, [monthTransactions, viewScope]);

  const upcomingBills = useMemo(
    () =>
      visibleTransactions
        .filter((t) => t.type === "expense" && t.status !== "paid")
        .sort((a, b) => a.due_date.localeCompare(b.due_date)),
    [visibleTransactions],
  );

  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const markPaidMutation = useMutation({
    mutationFn: (tx: Transaction) =>
      updateTransaction(tx.id, {
        status: "paid",
        paid_date: today,
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
    },
    onError: (err: Error) => setActionError(friendlyErrorMessage(err)),
  });

  const deleteTxMutation = useMutation({
    mutationFn: (id: string) => deleteTransaction(id),
    onSuccess: () => {
      setDeleteTxTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
    },
    onError: (err: Error) => {
      setDeleteTxTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const isLoading = transactionsQuery.isLoading || accountsQuery.isLoading;
  const loadError = transactionsQuery.error ?? categoriesQuery.error;

  return (
    <>
      <PageHeading
        title="Financeiro"
        description="Receitas, despesas, transferências, dívidas e planejamento mensal sem duplicidade."
      >
        <input
          type="month"
          aria-label="Mês de referência"
          className="native-select w-auto"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
        />
        <Button
          disabled={!isSupabaseConfigured}
          onClick={() => {
            setEditingTx(null);
            setTxOpen(true);
          }}
        >
          <Plus size={17} /> Novo lançamento
        </Button>
      </PageHeading>

      {!isSupabaseConfigured && (
        <div className="panel empty-panel" role="alert">
          <Wallet size={36} />
          <h2>Conexão com o banco pendente</h2>
          <p>
            Configure <strong>VITE_SUPABASE_URL</strong> e <strong>VITE_SUPABASE_ANON_KEY</strong>{" "}
            para usar o financeiro pessoal completo.
          </p>
        </div>
      )}

      {actionError && (
        <p className="auth-error mb-4" role="alert">
          {actionError}
        </p>
      )}

      {isSupabaseConfigured && isLoading && (
        <div className="panel goals-loading" role="status">
          <Loader2 size={22} className="animate-spin" /> Carregando financeiro...
        </div>
      )}

      {isSupabaseConfigured && !isLoading && loadError && (
        <div className="panel empty-panel" role="alert">
          <Wallet size={34} />
          <h2>Não foi possível carregar o financeiro</h2>
          <p>{friendlyErrorMessage(loadError as Error)}</p>
          <p className="form-hint">
            Se as tabelas da Fase 4 ainda não foram criadas, execute{" "}
            <strong>supabase/migrations/003_phase4_personal_and_job.sql</strong> no SQL Editor do
            Supabase.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void transactionsQuery.refetch();
              void categoriesQuery.refetch();
            }}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {isSupabaseConfigured && !isLoading && !loadError && (
        <div className="space-y-5">
          {/* Saldos reais por tipo de conta */}
          <div className="three-stats">
            <div className="stat-card featured">
              <div className="stat-top">
                <span>Saldo total nas contas</span>
                <span className="stat-icon">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(balances.totalBalance)}</div>
              <div className="stat-bottom">
                <span className="trend-text">{accounts.length} conta(s) ativa(s)</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Banco / Digital</span>
                <span className="stat-icon">
                  <Landmark size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(balances.bankBalance)}</div>
              <div className="stat-bottom">
                <span className="trend-text">Corrente, poupança e carteira</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Dinheiro em espécie</span>
                <span className="stat-icon">
                  <Banknote size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(balances.cashBalance)}</div>
              <div className="stat-bottom">
                <span className="trend-text">Contas do tipo Dinheiro</span>
              </div>
            </div>
          </div>

          {/* Alternador de visão: Pessoal | Profissional | Consolidado */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["personal", "Pessoal"],
                ["professional", "Profissional"],
                ["consolidated", "Consolidado"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={viewScope === key ? "default" : "outline"}
                onClick={() => setViewScope(key)}
              >
                {label}
              </Button>
            ))}
          </div>

          {/* KPIs comprometido vs disponível */}
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-top">
                <span>Receitas recebidas</span>
                <span className="stat-icon">
                  <ArrowDownLeft size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(displayedMetrics.receivedIncome)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Previsto: {formatBrl(displayedMetrics.expectedIncome)}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Despesas pagas</span>
                <span className="stat-icon negative">
                  <ArrowUpRight size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(displayedMetrics.paidExpenses)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Previsto: {formatBrl(displayedMetrics.expectedExpenses)}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Contas atrasadas</span>
                <span className="stat-icon negative">
                  <AlertTriangle size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(displayedMetrics.overdueExpenses)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  {displayedMetrics.overdueCount} vencida(s)
                </span>
              </div>
            </div>
            <div className="stat-card featured">
              <div className="stat-top">
                <span>Disponível no mês</span>
                <span className="stat-icon">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(displayedMetrics.availableAmount)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Comprometido: {formatBrl(displayedMetrics.committedAmount)}
                </span>
              </div>
            </div>
          </div>

          {/* Abas internas */}
          <div className="flex flex-wrap gap-2 border-b border-border pb-3">
            {(
              [
                ["transactions", "Lançamentos", Wallet],
                ["transfers", "Transferências", ArrowLeftRight],
                ["debts", "Dívidas e parcelamentos", Receipt],
                ["plan", "Planejamento mensal", Target],
              ] as const
            ).map(([key, label, Icon]) => (
              <Button
                key={key}
                size="sm"
                variant={activeTab === key ? "default" : "ghost"}
                onClick={() => setActiveTab(key)}
              >
                <Icon size={15} /> {label}
              </Button>
            ))}
          </div>

          {activeTab === "transactions" && (
            <div className="space-y-5">
              {upcomingBills.length > 0 && (
                <section className="panel">
                  <SectionTitle
                    title="Próximos vencimentos e atrasos"
                    subtitle="Contas ainda não pagas neste mês"
                  />
                  <div className="contributions-list mt-3">
                    {upcomingBills.slice(0, 6).map((tx) => {
                      const overdue = isTransactionOverdue(tx, today);
                      return (
                        <div className="contribution-row flex-wrap sm:flex-nowrap" key={tx.id}>
                          <span className="transaction-icon expense">
                            {overdue ? <AlertTriangle size={16} /> : <ArrowUpRight size={16} />}
                          </span>
                          <div className="transaction-description min-w-0 flex-1">
                            <strong>
                              {tx.description}
                              {overdue && (
                                <span className="ml-2 text-[11px] font-medium text-destructive">
                                  Atrasada
                                </span>
                              )}
                            </strong>
                            <span>
                              Venc.: {formatDateBr(tx.due_date)}
                              {tx.category_id && categoryNames.get(tx.category_id)
                                ? ` · ${categoryNames.get(tx.category_id)}`
                                : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 ml-auto">
                            <strong className="text-sm tabular-nums">
                              {formatBrl(tx.amount)}
                            </strong>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={markPaidMutation.isPending}
                              onClick={() => markPaidMutation.mutate(tx)}
                            >
                              <Check size={14} /> Marcar pago
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="panel">
                <SectionTitle
                  title="Lançamentos do mês"
                  subtitle={`Visão: ${
                    viewScope === "personal"
                      ? "Pessoal"
                      : viewScope === "professional"
                        ? "Profissional"
                        : "Consolidado"
                  } (transferências e metas ficam separadas)`}
                >
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setCategoryOpen(true)}>
                      <Tag size={14} /> Categorias
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingTx(null);
                        setTxOpen(true);
                      }}
                    >
                      <Plus size={14} /> Lançamento
                    </Button>
                  </div>
                </SectionTitle>

                {visibleTransactions.length === 0 ? (
                  <div className="contributions-empty mt-4">
                    <Wallet size={22} />
                    <p>
                      Nenhum lançamento encontrado neste período e visão. Cadastre sua primeira
                      receita ou despesa para acompanhar o orçamento.
                    </p>
                  </div>
                ) : (
                  <div className="contributions-list mt-3">
                    {visibleTransactions.map((tx) => {
                      const overdue = tx.type === "expense" && isTransactionOverdue(tx, today);
                      const isIncome = tx.type === "income";
                      return (
                        <div className="contribution-row flex-wrap sm:flex-nowrap" key={tx.id}>
                          <span className={`transaction-icon ${isIncome ? "income" : "expense"}`}>
                            {isIncome ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                          </span>
                          <div className="transaction-description min-w-0 flex-1">
                            <strong>
                              {tx.description}
                              <span
                                className={`ml-2 text-[11px] font-medium ${
                                  overdue ? "text-destructive" : "text-primary"
                                }`}
                              >
                                {overdue ? "Atrasada" : STATUS_LABELS[tx.status]}
                              </span>
                            </strong>
                            <span>
                              {tx.scope === "professional" ? "Profissional" : "Pessoal"} · Venc.:{" "}
                              {formatDateBr(tx.due_date)}
                              {tx.category_id && categoryNames.get(tx.category_id)
                                ? ` · ${categoryNames.get(tx.category_id)}`
                                : ""}
                              {tx.account_id && accountNames.get(tx.account_id)
                                ? ` · ${accountNames.get(tx.account_id)}`
                                : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 ml-auto">
                            <strong
                              className={`text-sm tabular-nums ${
                                isIncome ? "text-primary" : ""
                              }`}
                            >
                              {isIncome ? "+ " : "− "}
                              {formatBrl(tx.amount)}
                            </strong>
                            {tx.status !== "paid" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Marcar ${tx.description} como pago`}
                                onClick={() => markPaidMutation.mutate(tx)}
                              >
                                <Check size={14} />
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Editar ${tx.description}`}
                              onClick={() => {
                                setEditingTx(tx);
                                setTxOpen(true);
                              }}
                            >
                              <Pencil size={14} />
                            </Button>
                            <button
                              type="button"
                              className="icon-button subtle"
                              aria-label={`Excluir ${tx.description}`}
                              onClick={() => setDeleteTxTarget(tx)}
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
            </div>
          )}

          {activeTab === "transfers" && <TransfersPanel />}
          {activeTab === "debts" && <DebtsPanel />}
          {activeTab === "plan" && (
            <MonthlyPlanPanel
              selectedMonth={selectedMonth}
              realIncome={consolidated.consolidated.income}
              realExpenses={consolidated.consolidated.expenses}
              realGoalContributions={monthGoalContributionsReais}
            />
          )}
        </div>
      )}

      <TransactionDialog
        open={txOpen}
        onOpenChange={setTxOpen}
        editing={editingTx}
        defaultScope={viewScope === "professional" ? "professional" : "personal"}
        accounts={accounts}
        categories={categories}
      />

      <CategoryDialog open={categoryOpen} onOpenChange={setCategoryOpen} categories={categories} />

      <AlertDialog
        open={deleteTxTarget !== null}
        onOpenChange={(open) => !open && setDeleteTxTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteTxTarget?.description}" será removido permanentemente. Essa ação não pode ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteTxTarget && deleteTxMutation.mutate(deleteTxTarget.id)}
            >
              {deleteTxMutation.isPending ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function TransactionDialog({
  open,
  onOpenChange,
  editing,
  defaultScope,
  accounts,
  categories,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Transaction | null;
  defaultScope: FinanceScope;
  accounts: Array<{ id: string; name: string }>;
  categories: Category[];
}) {
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<FinanceScope>(defaultScope);
  const [type, setType] = useState<TransactionType>("expense");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(todayIso);
  const [paidDate, setPaidDate] = useState("");
  const [status, setStatus] = useState<TransactionStatus>("expected");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setScope(editing?.scope ?? defaultScope);
    setType(editing?.type ?? "expense");
    setDescription(editing?.description ?? "");
    setAmount(toInputDecimal(editing?.amount));
    setDueDate(editing?.due_date ?? todayIso());
    setPaidDate(editing?.paid_date ?? "");
    setStatus(editing?.status ?? "expected");
    setAccountId(editing?.account_id ?? "");
    setCategoryId(editing?.category_id ?? "");
    setNotes(editing?.notes ?? "");
    setError(null);
  }

  const filteredCategories = categories.filter((c) => c.scope === scope && c.type === type);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!description.trim()) throw new Error("Informe uma descrição.");
      const parsedAmount = parseDecimalInput(amount, { maxDecimals: 2 });
      if (parsedAmount === null) throw new Error("Informe um valor maior que zero.");
      if (!dueDate) throw new Error("Informe a data de vencimento.");

      const payload = {
        scope,
        type,
        description: description.trim(),
        amount: parsedAmount,
        due_date: dueDate,
        paid_date: status === "paid" ? paidDate || todayIso() : paidDate || null,
        status,
        account_id: accountId || null,
        category_id: categoryId || null,
        notes: notes.trim() || null,
      };
      if (editing) await updateTransaction(editing.id, payload);
      else await createTransaction(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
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
          <DialogTitle>{editing ? "Editar lançamento" : "Novo lançamento"}</DialogTitle>
          <DialogDescription>
            Separe claramente lançamentos pessoais e profissionais.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="tx-scope">Domínio</Label>
              <select
                id="tx-scope"
                className="native-select"
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value as FinanceScope);
                  setCategoryId("");
                }}
              >
                <option value="personal">Pessoal</option>
                <option value="professional">Profissional</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="tx-type">Tipo</Label>
              <select
                id="tx-type"
                className="native-select"
                value={type}
                onChange={(e) => {
                  setType(e.target.value as TransactionType);
                  setCategoryId("");
                }}
              >
                <option value="expense">Despesa</option>
                <option value="income">Receita</option>
              </select>
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="tx-desc">Descrição</Label>
            <Input
              id="tx-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Aluguel, Mercado, Serviço extra"
              maxLength={120}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="tx-amount">Valor (R$)</Label>
              <Input
                id="tx-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="tx-status">Status</Label>
              <select
                id="tx-status"
                className="native-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as TransactionStatus)}
              >
                <option value="expected">Previsto</option>
                <option value="paid">Pago / Recebido</option>
                <option value="overdue">Atrasado</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="tx-due">Vencimento / Data</Label>
              <Input
                id="tx-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="tx-paid">Data pagamento (opcional)</Label>
              <Input
                id="tx-paid"
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="tx-cat">Categoria (opcional)</Label>
              <select
                id="tx-cat"
                className="native-select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Sem categoria</option>
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="tx-acc">Conta (opcional)</Label>
              <select
                id="tx-acc"
                className="native-select"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              >
                <option value="">Sem conta vinculada</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="tx-notes">Observações (opcional)</Label>
            <Textarea
              id="tx-notes"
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
                "Criar lançamento"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoryDialog({
  open,
  onOpenChange,
  categories,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: Category[];
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [type, setType] = useState<TransactionType>("expense");
  const [scope, setScope] = useState<FinanceScope>("personal");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Informe o nome da categoria.");
      await createCategory({
        name: name.trim(),
        type,
        scope,
        color: null,
      });
    },
    onSuccess: () => {
      setName("");
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Categorias</DialogTitle>
          <DialogDescription>
            Crie categorias separadas para o financeiro pessoal e profissional.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            mutation.mutate();
          }}
          className="form-stack"
        >
          <div className="form-field">
            <Label htmlFor="cat-name">Nome</Label>
            <Input
              id="cat-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Alimentação, Moradia, Manutenção"
              maxLength={60}
              required
            />
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="cat-scope">Domínio</Label>
              <select
                id="cat-scope"
                className="native-select"
                value={scope}
                onChange={(e) => setScope(e.target.value as FinanceScope)}
              >
                <option value="personal">Pessoal</option>
                <option value="professional">Profissional</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="cat-type">Tipo</Label>
              <select
                id="cat-type"
                className="native-select"
                value={type}
                onChange={(e) => setType(e.target.value as TransactionType)}
              >
                <option value="expense">Despesa</option>
                <option value="income">Receita</option>
              </select>
            </div>
          </div>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? "Salvando..." : "Adicionar categoria"}
          </Button>
        </form>

        <div className="contributions-list mt-4">
          {categories.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhuma categoria criada ainda.</p>
          ) : (
            categories.map((cat) => (
              <div className="information-row" key={cat.id}>
                <span>{cat.name}</span>
                <strong className="text-xs text-muted-foreground">
                  {cat.scope === "professional" ? "Prof." : "Pessoal"} ·{" "}
                  {cat.type === "income" ? "Receita" : "Despesa"}
                </strong>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
