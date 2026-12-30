import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BriefcaseBusiness,
  CalendarDays,
  Loader2,
  Moon,
  Pencil,
  Plus,
  Settings2,
  Sun,
  Trash2,
  Wallet,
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
  createEmploymentEntry,
  deleteEmploymentEntry,
  fetchEmploymentEntries,
  fetchEmploymentSettings,
  updateEmploymentEntry,
  upsertEmploymentSettings,
  type EmploymentEntry,
  type EmploymentSettings,
} from "@/lib/phase4-api";
import {
  getShiftScheduleForMonth,
  type EmploymentEntryStatus,
  type EmploymentEntryType,
  type ShiftType,
} from "@/lib/personalFinance";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

const ENTRY_TYPE_LABELS: Record<EmploymentEntryType, string> = {
  salary: "Salário",
  advance: "Adiantamento",
  night_bonus: "Adicional noturno",
  overtime: "Hora extra",
  benefit: "Benefício",
  discount: "Desconto",
  other: "Outro",
};

const ENTRY_STATUS_LABELS: Record<EmploymentEntryStatus, string> = {
  expected: "Previsto",
  received: "Recebido",
  deducted: "Descontado",
};

const WEEKDAY_HEADERS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function currentMonthIso() {
  return new Date().toISOString().slice(0, 7);
}

function formatDateBr(iso: string | null) {
  if (!iso) return "—";
  return iso.slice(0, 10).split("-").reverse().join("/");
}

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

export function EmploymentSection({ selectedMonth }: { selectedMonth: string }) {
  const queryClient = useQueryClient();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<EmploymentEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmploymentEntry | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ["employment_settings"],
    queryFn: fetchEmploymentSettings,
    enabled: isSupabaseConfigured,
  });

  const entriesQuery = useQuery({
    queryKey: ["employment_entries", selectedMonth],
    queryFn: () => fetchEmploymentEntries(selectedMonth),
    enabled: isSupabaseConfigured,
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });

  const settings = settingsQuery.data ?? null;
  const entries = entriesQuery.data ?? [];
  const accounts = accountsQuery.data ?? [];
  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const [year, month] = useMemo(() => {
    const [y, m] = selectedMonth.split("-").map(Number);
    return [y || 2026, m || 1];
  }, [selectedMonth]);

  const schedule = useMemo(() => {
    if (!settings) return null;
    return getShiftScheduleForMonth(settings.shift_start_date, year, month, settings.shift_type);
  }, [settings, year, month]);

  const totals = useMemo(() => {
    let grossReceived = 0;
    let grossExpected = 0;
    let discounts = 0;
    for (const item of entries) {
      if (item.entry_type === "discount") {
        discounts += item.amount;
      } else {
        grossExpected += item.amount;
        if (item.status === "received") grossReceived += item.amount;
      }
    }
    return {
      grossExpected,
      grossReceived,
      discounts,
      netExpected: grossExpected - discounts,
    };
  }, [entries]);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteEmploymentEntry(id),
    onSuccess: () => {
      setDeleteTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["employment_entries"] });
    },
    onError: (err: Error) => {
      setDeleteTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  if (!isSupabaseConfigured) {
    return (
      <div className="panel empty-panel" role="alert">
        <BriefcaseBusiness size={36} />
        <h2>Conexão com o banco pendente</h2>
        <p>
          Configure <strong>VITE_SUPABASE_URL</strong> e <strong>VITE_SUPABASE_ANON_KEY</strong>{" "}
          para gerenciar seu emprego formal e a escala 12×36.
        </p>
      </div>
    );
  }

  const isLoading = settingsQuery.isLoading || entriesQuery.isLoading;
  const loadError = settingsQuery.error ?? entriesQuery.error;

  if (isLoading) {
    return (
      <div className="panel goals-loading" role="status">
        <Loader2 size={22} className="animate-spin" /> Carregando dados do emprego formal...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="panel empty-panel" role="alert">
        <BriefcaseBusiness size={34} />
        <h2>Não foi possível carregar o emprego formal</h2>
        <p>{friendlyErrorMessage(loadError as Error)}</p>
        <p className="form-hint">
          Se as tabelas da Fase 4 ainda não foram criadas, execute{" "}
          <strong>supabase/migrations/003_phase4_personal_and_job.sql</strong> no SQL Editor do
          Supabase.
        </p>
        <Button
          variant="outline"
          onClick={() => {
            void settingsQuery.refetch();
            void entriesQuery.refetch();
          }}
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  const estimatedMonthlyNet = settings
    ? settings.base_salary +
      settings.night_shift_bonus +
      settings.benefits_amount -
      settings.default_discounts
    : 0;

  return (
    <div className="space-y-5">
      {actionError && (
        <p className="auth-error" role="alert">
          {actionError}
        </p>
      )}

      {/* Resumo / Configuração */}
      {!settings ? (
        <section className="panel empty-panel">
          <BriefcaseBusiness size={36} />
          <h2>Configure seu emprego formal (12×36)</h2>
          <p>
            Nenhum valor salarial é fixado no app. Informe empresa, cargo, salário-base, adicional
            noturno, benefícios, descontos e a data de um plantão para gerar sua escala 12×36.
          </p>
          <Button onClick={() => setSettingsOpen(true)}>
            <Settings2 size={16} /> Configurar emprego
          </Button>
        </section>
      ) : (
        <>
          <div className="stats-grid">
            <div className="stat-card featured">
              <div className="stat-top">
                <span>Líquido estimado (base)</span>
                <span className="stat-icon">
                  <BriefcaseBusiness size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(estimatedMonthlyNet)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  {settings.company_name || "Empresa"} · {settings.role_title || "Cargo"}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Recebido no mês</span>
                <span className="stat-icon">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(totals.grossReceived)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Previsto: {formatBrl(totals.grossExpected)}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Descontos lançados</span>
                <span className="stat-icon negative">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(totals.discounts)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Líquido do mês: {formatBrl(totals.netExpected)}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Plantões em {selectedMonth}</span>
                <span className="stat-icon">
                  {settings.shift_type === "night" ? <Moon size={18} /> : <Sun size={18} />}
                </span>
              </div>
              <div className="stat-value">{schedule?.workDaysCount ?? 0}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  {schedule?.offDaysCount ?? 0} folga(s) ·{" "}
                  {settings.shift_type === "night" ? "Noturno" : "Diurno"}
                </span>
              </div>
            </div>
          </div>

          {/* Detalhes + botão editar */}
          <section className="panel">
            <SectionTitle
              title="Parâmetros salariais"
              subtitle="100% editáveis — atualize quando houver reajuste ou troca de escala"
            >
              <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
                <Settings2 size={15} /> Editar configuração
              </Button>
            </SectionTitle>
            <div className="two-columns mt-3">
              <div>
                <div className="information-row">
                  <span>Salário-base</span>
                  <strong>{formatBrl(settings.base_salary)}</strong>
                </div>
                <div className="information-row">
                  <span>Adicional noturno</span>
                  <strong>{formatBrl(settings.night_shift_bonus)}</strong>
                </div>
                <div className="information-row">
                  <span>Valor hora extra</span>
                  <strong>{formatBrl(settings.overtime_rate)}/h</strong>
                </div>
              </div>
              <div>
                <div className="information-row">
                  <span>Benefícios</span>
                  <strong>{formatBrl(settings.benefits_amount)}</strong>
                </div>
                <div className="information-row">
                  <span>Descontos padrão</span>
                  <strong>{formatBrl(settings.default_discounts)}</strong>
                </div>
                <div className="information-row">
                  <span>Plantão de referência</span>
                  <strong>
                    {formatDateBr(settings.shift_start_date)} (
                    {settings.shift_type === "night" ? "Noturno" : "Diurno"})
                  </strong>
                </div>
              </div>
            </div>
          </section>

          {/* Calendário 12x36 */}
          {schedule && (
            <section className="panel">
              <SectionTitle
                title="Calendário 12×36"
                subtitle={`${formatMonthLabel(selectedMonth)} — ${schedule.workDaysCount} plantões e ${schedule.offDaysCount} folgas`}
              />
              <div className="grid grid-cols-7 gap-1.5 mt-4 text-center">
                {WEEKDAY_HEADERS.map((label) => (
                  <div key={label} className="text-[11px] font-medium text-muted-foreground py-1">
                    {label}
                  </div>
                ))}
                {Array.from({ length: schedule.days[0]?.weekday ?? 0 }).map((_, idx) => (
                  <div key={`empty-${idx}`} />
                ))}
                {schedule.days.map((day) => (
                  <div
                    key={day.date}
                    className={`rounded-lg border px-1 py-2 text-xs flex flex-col items-center justify-center gap-0.5 ${
                      day.isWorkDay
                        ? "border-primary/40 bg-primary/15 text-foreground"
                        : "border-border bg-background/40 text-muted-foreground"
                    }`}
                  >
                    <strong className="tabular-nums text-[12px]">{day.dayOfMonth}</strong>
                    <span className="text-[9px] uppercase tracking-wider">
                      {day.isWorkDay ? (day.shiftType === "night" ? "Noite" : "Plantão") : "Folga"}
                    </span>
                  </div>
                ))}
              </div>
              <p className="panel-footnote mt-3">
                Projeção automática baseada no plantão de referência em{" "}
                {formatDateBr(settings.shift_start_date)}.
              </p>
            </section>
          )}
        </>
      )}

      {/* Lançamentos do emprego */}
      <section className="panel">
        <SectionTitle
          title="Holerite e lançamentos"
          subtitle={`Pagamentos, adiantamentos, horas extras e descontos em ${formatMonthLabel(selectedMonth)}`}
        >
          <Button
            size="sm"
            onClick={() => {
              setEditingEntry(null);
              setEntryOpen(true);
            }}
          >
            <Plus size={15} /> Novo lançamento
          </Button>
        </SectionTitle>

        {entries.length === 0 ? (
          <div className="contributions-empty">
            <CalendarDays size={22} />
            <p>
              Nenhum lançamento de emprego em {formatMonthLabel(selectedMonth)}. Registre salário,
              adiantamento, adicional noturno, hora extra ou desconto.
            </p>
          </div>
        ) : (
          <div className="contributions-list mt-3">
            {entries.map((entry) => {
              const isDiscount = entry.entry_type === "discount";
              const linkedAccount = entry.account_id ? accountNames.get(entry.account_id) : null;
              return (
                <div className="contribution-row flex-wrap sm:flex-nowrap" key={entry.id}>
                  <span className={`transaction-icon ${isDiscount ? "expense" : "income"}`}>
                    <BriefcaseBusiness size={16} />
                  </span>
                  <div className="transaction-description min-w-0 flex-1">
                    <strong>
                      {entry.description}
                      <span className="ml-2 text-[11px] font-medium text-primary">
                        {ENTRY_STATUS_LABELS[entry.status]}
                      </span>
                    </strong>
                    <span>
                      {ENTRY_TYPE_LABELS[entry.entry_type]}
                      {entry.due_date ? ` · Prev.: ${formatDateBr(entry.due_date)}` : ""}
                      {entry.paid_date ? ` · Pago: ${formatDateBr(entry.paid_date)}` : ""}
                      {linkedAccount ? ` · ${linkedAccount}` : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 ml-auto">
                    <strong
                      className={`text-sm tabular-nums ${isDiscount ? "text-destructive" : "text-primary"}`}
                    >
                      {isDiscount ? "− " : "+ "}
                      {formatBrl(entry.amount)}
                    </strong>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Editar ${entry.description}`}
                      onClick={() => {
                        setEditingEntry(entry);
                        setEntryOpen(true);
                      }}
                    >
                      <Pencil size={14} />
                    </Button>
                    <button
                      type="button"
                      className="icon-button subtle"
                      aria-label={`Excluir ${entry.description}`}
                      onClick={() => setDeleteTarget(entry)}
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

      <EmploymentSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        initial={settings}
      />

      <EmploymentEntryDialog
        open={entryOpen}
        onOpenChange={setEntryOpen}
        defaultMonth={selectedMonth || currentMonthIso()}
        editing={editingEntry}
        accounts={accounts}
      />

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              O lançamento "{deleteTarget?.description}" será removido permanentemente. Essa ação
              não pode ser desfeita.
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

function EmploymentSettingsDialog({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: EmploymentSettings | null;
}) {
  const queryClient = useQueryClient();
  const [companyName, setCompanyName] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [baseSalary, setBaseSalary] = useState("");
  const [nightBonus, setNightBonus] = useState("");
  const [overtimeRate, setOvertimeRate] = useState("");
  const [benefitsAmount, setBenefitsAmount] = useState("");
  const [defaultDiscounts, setDefaultDiscounts] = useState("");
  const [shiftStartDate, setShiftStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shiftType, setShiftType] = useState<ShiftType>("day");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setCompanyName(initial?.company_name ?? "");
    setRoleTitle(initial?.role_title ?? "");
    setBaseSalary(toInputDecimal(initial?.base_salary));
    setNightBonus(toInputDecimal(initial?.night_shift_bonus));
    setOvertimeRate(toInputDecimal(initial?.overtime_rate));
    setBenefitsAmount(toInputDecimal(initial?.benefits_amount));
    setDefaultDiscounts(toInputDecimal(initial?.default_discounts));
    setShiftStartDate(initial?.shift_start_date ?? new Date().toISOString().slice(0, 10));
    setShiftType(initial?.shift_type ?? "day");
    setError(null);
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const parsedBase = baseSalary.trim()
        ? parseDecimalInput(baseSalary, { allowZero: true, maxDecimals: 2 })
        : 0;
      const parsedNight = nightBonus.trim()
        ? parseDecimalInput(nightBonus, { allowZero: true, maxDecimals: 2 })
        : 0;
      const parsedOvertime = overtimeRate.trim()
        ? parseDecimalInput(overtimeRate, { allowZero: true, maxDecimals: 2 })
        : 0;
      const parsedBenefits = benefitsAmount.trim()
        ? parseDecimalInput(benefitsAmount, { allowZero: true, maxDecimals: 2 })
        : 0;
      const parsedDiscounts = defaultDiscounts.trim()
        ? parseDecimalInput(defaultDiscounts, { allowZero: true, maxDecimals: 2 })
        : 0;

      if (
        parsedBase === null ||
        parsedNight === null ||
        parsedOvertime === null ||
        parsedBenefits === null ||
        parsedDiscounts === null
      ) {
        throw new Error("Verifique os valores monetários informados (use apenas números válidos).");
      }
      if (!shiftStartDate) throw new Error("Informe a data de um plantão de referência.");

      await upsertEmploymentSettings({
        company_name: companyName.trim(),
        role_title: roleTitle.trim(),
        base_salary: parsedBase,
        night_shift_bonus: parsedNight,
        overtime_rate: parsedOvertime,
        benefits_amount: parsedBenefits,
        default_discounts: parsedDiscounts,
        shift_start_date: shiftStartDate,
        shift_type: shiftType,
      });
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["employment_settings"] });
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
          <DialogTitle>Configuração do emprego formal (12×36)</DialogTitle>
          <DialogDescription>
            Todos os valores ficam salvos na sua conta privada e podem ser ajustados a qualquer
            momento.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="emp-company">Empresa</Label>
              <Input
                id="emp-company"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Ex.: Nome da empresa"
                maxLength={100}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="emp-role">Cargo</Label>
              <Input
                id="emp-role"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Ex.: Frentista, Vigilante"
                maxLength={100}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="emp-base">Salário-base (R$)</Label>
              <Input
                id="emp-base"
                inputMode="decimal"
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="emp-night">Adicional noturno (R$)</Label>
              <Input
                id="emp-night"
                inputMode="decimal"
                value={nightBonus}
                onChange={(e) => setNightBonus(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="emp-ot">Valor da hora extra (R$)</Label>
              <Input
                id="emp-ot"
                inputMode="decimal"
                value={overtimeRate}
                onChange={(e) => setOvertimeRate(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="emp-benefits">Benefícios (R$)</Label>
              <Input
                id="emp-benefits"
                inputMode="decimal"
                value={benefitsAmount}
                onChange={(e) => setBenefitsAmount(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="emp-discounts">Descontos padrão (R$)</Label>
            <Input
              id="emp-discounts"
              inputMode="decimal"
              value={defaultDiscounts}
              onChange={(e) => setDefaultDiscounts(e.target.value)}
              placeholder="0,00"
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="emp-shift-date">Data de um plantão (referência)</Label>
              <Input
                id="emp-shift-date"
                type="date"
                value={shiftStartDate}
                onChange={(e) => setShiftStartDate(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="emp-shift-type">Turno</Label>
              <select
                id="emp-shift-type"
                className="native-select"
                value={shiftType}
                onChange={(e) => setShiftType(e.target.value as ShiftType)}
              >
                <option value="day">Diurno</option>
                <option value="night">Noturno</option>
              </select>
            </div>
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
                "Salvar configuração"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EmploymentEntryDialog({
  open,
  onOpenChange,
  defaultMonth,
  editing,
  accounts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMonth: string;
  editing: EmploymentEntry | null;
  accounts: Array<{ id: string; name: string }>;
}) {
  const queryClient = useQueryClient();
  const [referenceMonth, setReferenceMonth] = useState(defaultMonth);
  const [entryType, setEntryType] = useState<EmploymentEntryType>("salary");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [paidDate, setPaidDate] = useState("");
  const [status, setStatus] = useState<EmploymentEntryStatus>("expected");
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setReferenceMonth(editing?.reference_month ?? defaultMonth);
    setEntryType(editing?.entry_type ?? "salary");
    setDescription(editing?.description ?? "");
    setAmount(toInputDecimal(editing?.amount));
    setDueDate(editing?.due_date ?? "");
    setPaidDate(editing?.paid_date ?? "");
    setStatus(editing?.status ?? "expected");
    setAccountId(editing?.account_id ?? "");
    setNotes(editing?.notes ?? "");
    setError(null);
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!/^\d{4}-\d{2}$/.test(referenceMonth)) throw new Error("Selecione um mês válido.");
      if (!description.trim()) throw new Error("Informe uma descrição.");
      const parsedAmount = parseDecimalInput(amount, { maxDecimals: 2 });
      if (parsedAmount === null) throw new Error("Informe um valor maior que zero.");

      const payload = {
        reference_month: referenceMonth,
        entry_type: entryType,
        description: description.trim(),
        amount: parsedAmount,
        due_date: dueDate || null,
        paid_date: paidDate || null,
        status,
        account_id: accountId || null,
        notes: notes.trim() || null,
      };
      if (editing) await updateEmploymentEntry(editing.id, payload);
      else await createEmploymentEntry(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["employment_entries"] });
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
            {editing ? "Editar lançamento de emprego" : "Novo lançamento de emprego"}
          </DialogTitle>
          <DialogDescription>
            Registre salários, adiantamentos, adicional noturno, horas extras, benefícios ou
            descontos.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="entry-month">Mês de referência</Label>
              <Input
                id="entry-month"
                type="month"
                value={referenceMonth}
                onChange={(e) => setReferenceMonth(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="entry-type">Tipo</Label>
              <select
                id="entry-type"
                className="native-select"
                value={entryType}
                onChange={(e) => {
                  const next = e.target.value as EmploymentEntryType;
                  setEntryType(next);
                  if (next === "discount" && status === "received") setStatus("deducted");
                }}
              >
                {Object.entries(ENTRY_TYPE_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="entry-desc">Descrição</Label>
            <Input
              id="entry-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Salário líquido, Vale dia 20, 4h extras"
              maxLength={120}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="entry-amount">Valor (R$)</Label>
              <Input
                id="entry-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="entry-status">Status</Label>
              <select
                id="entry-status"
                className="native-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as EmploymentEntryStatus)}
              >
                <option value="expected">Previsto</option>
                <option value="received">Recebido</option>
                <option value="deducted">Descontado</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="entry-due">Data prevista (opcional)</Label>
              <Input
                id="entry-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="entry-paid">Data efetiva (opcional)</Label>
              <Input
                id="entry-paid"
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
              />
            </div>
          </div>

          {accounts.length > 0 && (
            <div className="form-field">
              <Label htmlFor="entry-account">Conta vinculada (opcional)</Label>
              <select
                id="entry-account"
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

          <div className="form-field">
            <Label htmlFor="entry-notes">Observações (opcional)</Label>
            <Textarea
              id="entry-notes"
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
                "Adicionar lançamento"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
