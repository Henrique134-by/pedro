import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Loader2, Trash2 } from "lucide-react";
import { SectionTitle } from "@/components/shared/page-elements";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  createAccountTransfer,
  deleteAccountTransfer,
  fetchAccountTransfers,
  type AccountTransfer,
} from "@/lib/phase4-api";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

function formatDateBr(iso: string) {
  return iso.slice(0, 10).split("-").reverse().join("/");
}

export function TransfersPanel() {
  const queryClient = useQueryClient();
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState("");
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AccountTransfer | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });

  const transfersQuery = useQuery({
    queryKey: ["account_transfers"],
    queryFn: fetchAccountTransfers,
    enabled: isSupabaseConfigured,
  });

  const accounts = accountsQuery.data ?? [];
  const transfers = transfersQuery.data ?? [];
  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!fromId || !toId) throw new Error("Selecione as contas de origem e destino.");
      if (fromId === toId) {
        throw new Error("A conta de origem e a conta de destino precisam ser diferentes.");
      }
      const parsed = parseDecimalInput(amount, { maxDecimals: 2 });
      if (parsed === null) throw new Error("Informe um valor maior que zero.");
      if (!transferDate) throw new Error("Informe a data da transferência.");

      await createAccountTransfer({
        from_account_id: fromId,
        to_account_id: toId,
        amount: parsed,
        transfer_date: transferDate,
        description: description.trim() || null,
        notes: null,
      });
    },
    onSuccess: () => {
      setAmount("");
      setDescription("");
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["account_transfers"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAccountTransfer(id),
    onSuccess: () => {
      setDeleteTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["account_transfers"] });
    },
    onError: (err: Error) => {
      setDeleteTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    createMutation.mutate();
  }

  return (
    <div className="space-y-5">
      <section className="panel">
        <SectionTitle
          title="Transferência entre contas"
          subtitle="Movimentações internas NÃO são contabilizadas como receita ou despesa."
        />

        {accounts.length < 2 ? (
          <div className="contributions-empty mt-4">
            <ArrowLeftRight size={22} />
            <p>
              Cadastre pelo menos duas contas em <strong>Contas e cartões</strong> para registrar
              transferências internas (ex.: Banco → Dinheiro em espécie).
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="form-stack mt-4" noValidate>
            <div className="form-row">
              <div className="form-field">
                <Label htmlFor="transfer-from">Conta de origem</Label>
                <select
                  id="transfer-from"
                  className="native-select"
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                  required
                >
                  <option value="">Selecione...</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <Label htmlFor="transfer-to">Conta de destino</Label>
                <select
                  id="transfer-to"
                  className="native-select"
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                  required
                >
                  <option value="">Selecione...</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <Label htmlFor="transfer-amount">Valor (R$)</Label>
                <Input
                  id="transfer-amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0,00"
                  required
                />
              </div>
              <div className="form-field">
                <Label htmlFor="transfer-date">Data</Label>
                <Input
                  id="transfer-date"
                  type="date"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <Label htmlFor="transfer-desc">Descrição (opcional)</Label>
              <Input
                id="transfer-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex.: Saque para despesas da semana"
                maxLength={120}
              />
            </div>

            {error && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Registrando...
                </>
              ) : (
                <>
                  <ArrowLeftRight size={15} /> Registrar transferência
                </>
              )}
            </Button>
          </form>
        )}
      </section>

      <section className="panel">
        <SectionTitle title="Histórico de transferências" subtitle="Registros recentes" />
        {actionError && (
          <p className="auth-error mt-3" role="alert">
            {actionError}
          </p>
        )}
        {transfersQuery.isLoading ? (
          <div className="contributions-empty mt-4" role="status">
            <Loader2 size={18} className="animate-spin" /> Carregando transferências...
          </div>
        ) : transfersQuery.isError ? (
          <div className="contributions-empty mt-4" role="alert">
            <p>{friendlyErrorMessage(transfersQuery.error as Error)}</p>
            <Button variant="outline" size="sm" onClick={() => transfersQuery.refetch()}>
              Tentar novamente
            </Button>
          </div>
        ) : transfers.length === 0 ? (
          <div className="contributions-empty mt-4">
            <ArrowLeftRight size={22} />
            <p>Nenhuma transferência entre contas registrada ainda.</p>
          </div>
        ) : (
          <div className="contributions-list mt-3">
            {transfers.map((tr) => (
              <div className="contribution-row" key={tr.id}>
                <span className="transaction-icon">
                  <ArrowLeftRight size={16} />
                </span>
                <div className="transaction-description min-w-0 flex-1">
                  <strong>
                    {accountNames.get(tr.from_account_id) ?? "Conta"} →{" "}
                    {accountNames.get(tr.to_account_id) ?? "Conta"}
                  </strong>
                  <span>
                    {formatDateBr(tr.transfer_date)}
                    {tr.description ? ` · ${tr.description}` : ""}
                  </span>
                </div>
                <strong className="text-sm tabular-nums">{formatBrl(tr.amount)}</strong>
                <button
                  type="button"
                  className="icon-button subtle"
                  aria-label="Excluir transferência"
                  onClick={() => setDeleteTarget(tr)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir transferência?</AlertDialogTitle>
            <AlertDialogDescription>
              O registro de {deleteTarget ? formatBrl(deleteTarget.amount) : ""} será removido. Essa
              ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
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
