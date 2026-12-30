import { useState, type FormEvent } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  Plus,
  Trash2,
  HandCoins,
  Wallet,
  CreditCard,
  Banknote,
  Coins,
  Landmark,
} from "lucide-react";
import { PageHeading, SectionTitle } from "@/components/shared/page-elements";
import { TransfersPanel } from "@/components/phase4/transfers-panel";
import {
  fetchContributions,
  fetchAccounts,
  createContribution,
  deleteContribution,
  createAccount,
  deleteAccount,
  friendlyErrorMessage,
  type AccountType,
} from "@/lib/finance-api";
import { computeAccountBalances } from "@/lib/personalFinance";
import { formatBrl, formatMoney, parseMoneyInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Conta corrente",
  wallet: "Carteira digital",
  savings: "Poupança",
  cash: "Dinheiro",
};

const ACCOUNT_TYPE_ICONS: Record<AccountType, typeof Wallet> = {
  checking: CreditCard,
  wallet: Wallet,
  savings: Coins,
  cash: Banknote,
};

export function ContributionsSection({ goalId }: { goalId: string }) {
  return (
    <div className="contributions-panel">
      <SectionTitle title="Contribuições" subtitle="Dinheiro reservado para esta meta" />
      <ContributionForm goalId={goalId} />
      <ContributionList goalId={goalId} />
    </div>
  );
}

function ContributionForm({ goalId }: { goalId: string }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountId, setAccountId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });
  const accounts = accountsQuery.data ?? [];

  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = parseMoneyInput(amount);
      if (parsed === null) throw new Error("Informe um valor maior que zero.");
      if (!date) throw new Error("Informe a data da contribuição.");
      await createContribution({
        goal_id: goalId,
        account_id: accountId || null,
        amount: parsed,
        contribution_date: date,
        notes: notes.trim() || null,
      });
    },
    onSuccess: () => {
      setAmount("");
      setAccountId("");
      setNotes("");
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["goals"] });
      queryClient.invalidateQueries({ queryKey: ["contributions", goalId] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    mutation.mutate();
  }

  return (
    <form onSubmit={handleSubmit} className="form-stack" noValidate>
      <div className="form-row">
        <div className="form-field">
          <Label htmlFor="contribution-amount">Valor (R$)</Label>
          <Input
            id="contribution-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="50,00"
            required
          />
        </div>
        <div className="form-field">
          <Label htmlFor="contribution-date">Data</Label>
          <Input
            id="contribution-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </div>
      </div>
      {accounts.length > 0 && (
        <div className="form-field">
          <Label htmlFor="contribution-account">Conta de origem (opcional)</Label>
          <select
            id="contribution-account"
            className="native-select"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
          >
            <option value="">Sem conta vinculada</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({ACCOUNT_TYPE_LABELS[acc.type] ?? acc.type})
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="form-field">
        <Label htmlFor="contribution-notes">Observação (opcional)</Label>
        <Input
          id="contribution-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ex.: 13º, bônus, sobra do mês"
          maxLength={200}
        />
      </div>
      {accounts.length === 0 && (
        <p className="form-hint">
          Nenhuma conta cadastrada ainda. Você pode registrar contribuições agora ou cadastrar contas
          em "Contas e cartões" para vinculá-las.
        </p>
      )}
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? (
          <>
            <Loader2 size={16} className="animate-spin" /> Registrando...
          </>
        ) : (
          <>
            <Plus size={16} /> Registrar contribuição
          </>
        )}
      </Button>
    </form>
  );
}

function ContributionList({ goalId }: { goalId: string }) {
  const queryClient = useQueryClient();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });
  const accountNames = new Map((accountsQuery.data ?? []).map((a) => [a.id, a.name]));

  const contributionsQuery = useQuery({
    queryKey: ["contributions", goalId],
    queryFn: () => fetchContributions(goalId),
    enabled: isSupabaseConfigured,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteContribution(id),
    onSuccess: () => {
      setDeleteId(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["goals"] });
      queryClient.invalidateQueries({ queryKey: ["contributions", goalId] });
    },
    onError: (err: Error) => {
      setDeleteId(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  if (contributionsQuery.isLoading) {
    return (
      <div className="contributions-empty" role="status">
        <Loader2 size={18} className="animate-spin" /> Carregando contribuições...
      </div>
    );
  }

  if (contributionsQuery.isError) {
    return (
      <div className="contributions-empty" role="alert">
        <p>{friendlyErrorMessage(contributionsQuery.error)}</p>
        <Button variant="outline" size="sm" onClick={() => contributionsQuery.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  const contributions = contributionsQuery.data ?? [];

  if (contributions.length === 0) {
    return (
      <div className="contributions-empty">
        <HandCoins size={22} />
        <p>Nenhuma contribuição ainda. Reserve o primeiro valor para esta meta.</p>
      </div>
    );
  }

  return (
    <div className="contributions-list">
      {actionError && (
        <p className="auth-error" role="alert">
          {actionError}
        </p>
      )}
      {contributions.map((item) => {
        const linkedAccount = item.account_id ? accountNames.get(item.account_id) : undefined;
        return (
          <div className="contribution-row" key={item.id}>
            <span className="transaction-icon income">
              <HandCoins size={16} />
            </span>
            <div className="transaction-description">
              <strong>{formatMoney(item.amount)}</strong>
              <span>
                {item.contribution_date.split("-").reverse().join("/")}
                {linkedAccount ? ` · ${linkedAccount}` : ""}
                {item.notes ? ` · ${item.notes}` : ""}
              </span>
            </div>
            <button
              type="button"
              className="icon-button subtle"
              aria-label={`Excluir contribuição de ${formatMoney(item.amount)}`}
              onClick={() => setDeleteId(item.id)}
            >
              <Trash2 size={15} />
            </button>
          </div>
        );
      })}

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir contribuição?</AlertDialogTitle>
            <AlertDialogDescription>
              O valor reservado será removido e o progresso da meta será recalculado. Essa ação não
              pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteId && deleteMutation.mutate(deleteId)}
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

export function AccountsSection() {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("checking");
  const [balance, setBalance] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });
  const accounts = accountsQuery.data ?? [];

  const createMutation = useMutation({
    mutationFn: async () => {
      const parsed = balance.trim() === "" ? 0 : parseMoneyInput(balance, { allowZero: true });
      if (!name.trim()) throw new Error("Dê um nome para a conta.");
      if (parsed === null) throw new Error("Informe um saldo inicial válido (zero ou maior).");
      await createAccount({ name: name.trim(), type, initial_balance: parsed });
    },
    onSuccess: () => {
      setFormOpen(false);
      setName("");
      setBalance("");
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: () => {
      setDeleteTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["contributions"] });
    },
    onError: (err: Error) => {
      setDeleteTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  return (
    <>
      <PageHeading
        title="Contas e cartões"
        description="Cadastre onde seu dinheiro fica guardado para vincular às metas."
      >
        <Button onClick={() => setFormOpen(true)} disabled={!isSupabaseConfigured}>
          <Plus size={17} /> Nova conta
        </Button>
      </PageHeading>

      {!isSupabaseConfigured && (
        <div className="panel empty-panel" role="alert">
          <Wallet size={36} />
          <h2>Conexão com o banco pendente</h2>
          <p>
            Configure <strong>VITE_SUPABASE_URL</strong> e <strong>VITE_SUPABASE_ANON_KEY</strong>{" "}
            para gerenciar suas contas reais.
          </p>
        </div>
      )}

      {actionError && (
        <p className="auth-error mb-4" role="alert">
          {actionError}
        </p>
      )}

      {isSupabaseConfigured && accountsQuery.isLoading && (
        <div className="panel goals-loading" role="status">
          <Loader2 size={22} className="animate-spin" /> Carregando contas...
        </div>
      )}

      {isSupabaseConfigured && accountsQuery.isError && (
        <div className="panel empty-panel" role="alert">
          <Wallet size={34} />
          <h2>Não foi possível carregar as contas</h2>
          <p>{friendlyErrorMessage(accountsQuery.error)}</p>
          <Button variant="outline" onClick={() => accountsQuery.refetch()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {isSupabaseConfigured && !accountsQuery.isLoading && !accountsQuery.isError && accounts.length === 0 && (
        <section className="panel empty-panel">
          <Wallet size={36} />
          <h2>Cadastre sua primeira conta</h2>
          <p>
            Onde o seu dinheiro fica? Conta corrente, carteira digital, poupança ou dinheiro físico
            — cadastre para organizar suas reservas.
          </p>
          <Button onClick={() => setFormOpen(true)}>
            <Plus size={17} /> Criar conta
          </Button>
        </section>
      )}

      {isSupabaseConfigured && accounts.length > 0 && (() => {
        const balances = computeAccountBalances(accounts);
        return (
          <div className="space-y-5">
            <div className="three-stats">
              <div className="stat-card featured">
                <div className="stat-top">
                  <span>Saldo total real</span>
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

            <section className="panel">
              <SectionTitle title="Suas contas" subtitle="Toque em excluir para remover uma conta" />
              <div>
                {accounts.map((account) => {
                  const Icon = ACCOUNT_TYPE_ICONS[account.type] ?? Wallet;
                  return (
                    <div className="account-row" key={account.id}>
                      <span className="feature-icon">
                        <Icon size={20} />
                      </span>
                      <div>
                        <strong>{account.name}</strong>
                        <span>{ACCOUNT_TYPE_LABELS[account.type] ?? account.type}</span>
                      </div>
                      <strong>{formatMoney(account.current_balance)}</strong>
                      <button
                        type="button"
                        className="icon-button subtle"
                        aria-label={`Excluir conta ${account.name}`}
                        onClick={() => setDeleteTarget(account.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <TransfersPanel />
          </div>
        );
      })()}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nova conta</DialogTitle>
            <DialogDescription>
              Cadastre onde seu dinheiro fica guardado. Você pode editar depois.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              createMutation.mutate();
            }}
            className="form-stack"
            noValidate
          >
            <div className="form-field">
              <Label htmlFor="account-name">Nome da conta</Label>
              <Input
                id="account-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Conta principal"
                required
                maxLength={60}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="account-type">Tipo</Label>
              <select
                id="account-type"
                className="native-select"
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
              >
                <option value="checking">Conta corrente</option>
                <option value="wallet">Carteira digital</option>
                <option value="savings">Poupança</option>
                <option value="cash">Dinheiro</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="account-balance">Saldo inicial (R$)</Label>
              <Input
                id="account-balance"
                inputMode="decimal"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                placeholder="0,00"
              />
            </div>
            {error && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Salvando...
                  </>
                ) : (
                  "Criar conta"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir conta?</AlertDialogTitle>
            <AlertDialogDescription>
              A conta será removida permanentemente. Contribuições vinculadas a ela continuarão
              existindo, mas ficarão sem conta associada. Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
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
    </>
  );
}
