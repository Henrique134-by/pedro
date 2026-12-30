import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BriefcaseBusiness,
  CalendarDays,
  Check,
  Loader2,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  Wallet,
} from "lucide-react";
import { PageHeading, SectionTitle } from "@/components/shared/page-elements";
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
  createEmploymentConfig,
  createPayrollEntry,
  deleteEmploymentConfig,
  deletePayrollEntry,
  fetchEmploymentConfigs,
  fetchPayrollEntries,
  updateEmploymentConfig,
  updatePayrollEntry,
  type EmploymentConfig,
  type PayrollEntry,
} from "@/lib/phase5-api";
import {
  computePayrollSummary,
  isPayrollDeductionType,
  projectWorkSchedule,
  type PayrollEntryStatus,
  type PayrollEntryType,
  type ScheduleType,
  type ShiftPeriod,
} from "@/lib/employmentAndVehicles";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

const SCHEDULE_LABELS: Record<ScheduleType, string> = {
  "12x36": "12×36",
  "5x2": "5×2",
  "6x1": "6×1",
  custom: "Personalizada",
};

const PERIOD_LABELS: Record<ShiftPeriod, string> = {
  day: "Diurno",
  night: "Noturno",
  mixed: "Misto",
};

const ENTRY_TYPE_LABELS: Record<PayrollEntryType, string> = {
  salary: "Salário-base",
  advance: "Adiantamento",
  night_bonus: "Adicional noturno",
  overtime: "Hora extra",
  benefit: "Benefício",
  discount: "Desconto",
  thirteenth: "13º salário",
  vacation: "Férias",
  other: "Outro",
};

const STATUS_LABELS: Record<PayrollEntryStatus, string> = {
  expected: "Previsto",
  received: "Recebido",
  deducted: "Descontado",
};

const WEEKDAY_HEADERS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function currentMonthIso() {
  return new Date().toISOString().slice(0, 7);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatDateBr(iso: string | null) {
  if (!iso) return "—";
  return iso.slice(0, 10).split("-").reverse().join("/");
}

function formatMonthLabel(monthStr: string): string {
  const [y, m] = monthStr.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, 15)));
}

function toInputDecimal(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value) || value === 0) return "";
  return String(value).replace(".", ",");
}

export function EmploymentFormalPage() {
  const queryClient = useQueryClient();
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIso);
  const [selectedEmploymentId, setSelectedEmploymentId] = useState<string>("auto");
  const [statusFilter, setStatusFilter] = useState<"all" | PayrollEntryStatus>("all");

  const [configOpen, setConfigOpen] = useState(false);
  const [editingConfig, setEditingConfig] = useState<EmploymentConfig | null>(null);
  const [deleteConfigTarget, setDeleteConfigTarget] = useState<EmploymentConfig | null>(null);

  const [entryOpen, setEntryOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<PayrollEntry | null>(null);
  const [deleteEntryTarget, setDeleteEntryTarget] = useState<PayrollEntry | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const configsQuery = useQuery({
    queryKey: ["employment_configs"],
    queryFn: fetchEmploymentConfigs,
    enabled: isSupabaseConfigured,
  });

  const entriesQuery = useQuery({
    queryKey: ["payroll_entries", selectedMonth],
    queryFn: () => fetchPayrollEntries({ referenceMonth: selectedMonth }),
    enabled: isSupabaseConfigured,
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });

  const configs = configsQuery.data ?? [];
  const allMonthEntries = entriesQuery.data ?? [];
  const accounts = accountsQuery.data ?? [];
  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const activeConfig = useMemo(() => {
    if (configs.length === 0) return null;
    if (selectedEmploymentId !== "auto") {
      const found = configs.find((c) => c.id === selectedEmploymentId);
      if (found) return found;
    }
    return configs.find((c) => c.is_active) ?? configs[0] ?? null;
  }, [configs, selectedEmploymentId]);

  const employmentEntries = useMemo(() => {
    if (!activeConfig) return [];
    return allMonthEntries.filter((e) => e.employment_id === activeConfig.id);
  }, [allMonthEntries, activeConfig]);

  const filteredEntries = useMemo(() => {
    if (statusFilter === "all") return employmentEntries;
    return employmentEntries.filter((e) => e.status === statusFilter);
  }, [employmentEntries, statusFilter]);

  const summary = useMemo(() => computePayrollSummary(employmentEntries), [employmentEntries]);

  const [year, month] = useMemo(() => {
    const [y, m] = selectedMonth.split("-").map(Number);
    return [y || 2026, m || 1];
  }, [selectedMonth]);

  const schedule = useMemo(() => {
    if (!activeConfig) return null;
    return projectWorkSchedule({
      scheduleType: activeConfig.schedule_type,
      referenceDate: activeConfig.schedule_reference_date,
      year,
      month,
      shiftPeriod: activeConfig.shift_period,
    });
  }, [activeConfig, year, month]);

  const deleteConfigMutation = useMutation({
    mutationFn: (id: string) => deleteEmploymentConfig(id),
    onSuccess: () => {
      setDeleteConfigTarget(null);
      setSelectedEmploymentId("auto");
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["employment_configs"] });
      queryClient.invalidateQueries({ queryKey: ["payroll_entries"] });
    },
    onError: (err: Error) => {
      setDeleteConfigTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const deleteEntryMutation = useMutation({
    mutationFn: (id: string) => deletePayrollEntry(id),
    onSuccess: () => {
      setDeleteEntryTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["payroll_entries"] });
    },
    onError: (err: Error) => {
      setDeleteEntryTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const markSettledMutation = useMutation({
    mutationFn: (entry: PayrollEntry) =>
      updatePayrollEntry(entry.id, {
        status: isPayrollDeductionType(entry.entry_type) ? "deducted" : "received",
        paid_date: todayIso(),
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["payroll_entries"] });
    },
    onError: (err: Error) => setActionError(friendlyErrorMessage(err)),
  });

  const isLoading = configsQuery.isLoading || entriesQuery.isLoading;
  const loadError = configsQuery.error ?? entriesQuery.error;

  return (
    <div className="space-y-5">
      <PageHeading
        title="Emprego formal"
        description="Vínculos, escalas configuráveis, holerites, adicionais, horas extras e descontos."
      >
        <input
          type="month"
          aria-label="Mês de referência da folha"
          className="native-select w-auto"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
        />
        <Button
          disabled={!isSupabaseConfigured}
          onClick={() => {
            setEditingConfig(null);
            setConfigOpen(true);
          }}
        >
          <Plus size={16} /> Novo vínculo
        </Button>
      </PageHeading>

      {!isSupabaseConfigured && (
        <div className="panel empty-panel" role="alert">
          <BriefcaseBusiness size={36} />
          <h2>Conexão com o banco pendente</h2>
          <p>
            Configure <strong>VITE_SUPABASE_URL</strong> e <strong>VITE_SUPABASE_ANON_KEY</strong>{" "}
            para gerenciar seus vínculos e holerites reais.
          </p>
        </div>
      )}

      {actionError && (
        <p className="auth-error" role="alert">
          {actionError}
        </p>
      )}

      {isSupabaseConfigured && isLoading && (
        <div className="panel goals-loading" role="status">
          <Loader2 size={22} className="animate-spin" /> Carregando emprego formal...
        </div>
      )}

      {isSupabaseConfigured && !isLoading && loadError && (
        <div className="panel empty-panel" role="alert">
          <BriefcaseBusiness size={34} />
          <h2>Não foi possível carregar o emprego formal</h2>
          <p>{friendlyErrorMessage(loadError as Error)}</p>
          <p className="form-hint">
            Se as tabelas da Fase 5 ainda não foram criadas, execute{" "}
            <strong>supabase/migrations/004_phase5_employment_and_vehicles.sql</strong> no SQL Editor
            do Supabase.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void configsQuery.refetch();
              void entriesQuery.refetch();
            }}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {isSupabaseConfigured && !isLoading && !loadError && configs.length === 0 && (
        <section className="panel empty-panel">
          <BriefcaseBusiness size={36} />
          <h2>Cadastre seu primeiro vínculo formal</h2>
          <p>
            Nenhum salário, cargo ou escala é fixado no app. Configure empresa, cargo, salário-base,
            adicional noturno, hora extra, benefícios, descontos e sua escala (12×36, 5×2, 6×1 ou
            personalizada).
          </p>
          <Button
            onClick={() => {
              setEditingConfig(null);
              setConfigOpen(true);
            }}
          >
            <Plus size={16} /> Cadastrar vínculo
          </Button>
        </section>
      )}

      {isSupabaseConfigured && !isLoading && !loadError && activeConfig && (
        <>
          {/* Seletor de vínculo quando houver mais de 1 */}
          {configs.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              {configs.map((cfg) => (
                <Button
                  key={cfg.id}
                  size="sm"
                  variant={activeConfig.id === cfg.id ? "default" : "outline"}
                  onClick={() => setSelectedEmploymentId(cfg.id)}
                >
                  {cfg.employer_name || cfg.role_title || "Vínculo"}
                </Button>
              ))}
            </div>
          )}

          {/* Resumo da folha */}
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-top">
                <span>Bruto previsto</span>
                <span className="stat-icon">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(summary.grossExpected)}</div>
              <div className="stat-bottom">
                <span className="trend-text">Recebido: {formatBrl(summary.grossReceived)}</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Descontos e adiantamentos</span>
                <span className="stat-icon negative">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(summary.totalDeductionsExpected)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Adiant.: {formatBrl(summary.advancesExpected)} · Desc.:{" "}
                  {formatBrl(summary.discountsExpected)}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Líquido previsto</span>
                <span className="stat-icon">
                  <BriefcaseBusiness size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(summary.netExpected)}</div>
              <div className="stat-bottom">
                <span className="trend-text">Bruto − adiant. − descontos</span>
              </div>
            </div>
            <div className="stat-card featured">
              <div className="stat-top">
                <span>Líquido recebido</span>
                <span className="stat-icon">
                  <Check size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(summary.netReceived)}</div>
              <div className="stat-bottom">
                <span className="trend-text">Efetivamente liquidado no mês</span>
              </div>
            </div>
          </div>

          {/* Dados do vínculo */}
          <section className="panel">
            <SectionTitle
              title={activeConfig.employer_name || "Vínculo formal"}
              subtitle={`${activeConfig.role_title || "Cargo não informado"} · Escala ${SCHEDULE_LABELS[activeConfig.schedule_type]} (${PERIOD_LABELS[activeConfig.shift_period]})`}
            >
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditingConfig(activeConfig);
                    setConfigOpen(true);
                  }}
                >
                  <Settings2 size={14} /> Editar vínculo
                </Button>
                <button
                  type="button"
                  className="icon-button subtle"
                  aria-label="Excluir vínculo"
                  onClick={() => setDeleteConfigTarget(activeConfig)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </SectionTitle>
            <div className="two-columns mt-3">
              <div>
                <div className="information-row">
                  <span>Salário-base</span>
                  <strong>{formatBrl(activeConfig.base_salary)}</strong>
                </div>
                <div className="information-row">
                  <span>Adicional noturno</span>
                  <strong>{formatBrl(activeConfig.night_shift_bonus)}</strong>
                </div>
                <div className="information-row">
                  <span>Valor hora extra</span>
                  <strong>{formatBrl(activeConfig.overtime_rate)}/h</strong>
                </div>
              </div>
              <div>
                <div className="information-row">
                  <span>Benefícios</span>
                  <strong>{formatBrl(activeConfig.benefits_amount)}</strong>
                </div>
                <div className="information-row">
                  <span>Descontos padrão</span>
                  <strong>{formatBrl(activeConfig.default_discounts)}</strong>
                </div>
                <div className="information-row">
                  <span>Referência da escala</span>
                  <strong>{formatDateBr(activeConfig.schedule_reference_date)}</strong>
                </div>
              </div>
            </div>
          </section>

          {/* Calendário visual de escala */}
          {schedule && (
            <section className="panel">
              <SectionTitle
                title={`Calendário de escala — ${SCHEDULE_LABELS[activeConfig.schedule_type]}`}
                subtitle={
                  schedule.isCustom
                    ? "Escala personalizada — nenhum padrão automático é imposto."
                    : `${formatMonthLabel(selectedMonth)}: ${schedule.workDaysCount} dia(s) de trabalho e ${schedule.offDaysCount} folga(s)`
                }
              />
              {schedule.isCustom ? (
                <div className="contributions-empty mt-4">
                  <CalendarDays size={22} />
                  <p>
                    Você selecionou <strong>escala personalizada</strong>. Altere para 12×36, 5×2 ou
                    6×1 quando quiser projeção automática no calendário.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-7 gap-1.5 mt-4 text-center">
                  {WEEKDAY_HEADERS.map((label) => (
                    <div
                      key={label}
                      className="text-[11px] font-medium text-muted-foreground py-1"
                    >
                      {label}
                    </div>
                  ))}
                  {Array.from({ length: schedule.days[0]?.weekday ?? 0 }).map((_, idx) => (
                    <div key={`pad-${idx}`} />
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
                        {day.isWorkDay ? "Trabalho" : "Folga"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Lançamentos da folha */}
          <section className="panel">
            <SectionTitle
              title="Lançamentos da folha"
              subtitle={`Holerite, adiantamentos, horas extras e descontos em ${formatMonthLabel(selectedMonth)}`}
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

            <div className="flex flex-wrap gap-2 mt-4">
              {(
                [
                  ["all", "Todos"],
                  ["expected", "Previstos"],
                  ["received", "Recebidos"],
                  ["deducted", "Descontados"],
                ] as const
              ).map(([key, label]) => (
                <Button
                  key={key}
                  size="sm"
                  variant={statusFilter === key ? "default" : "outline"}
                  onClick={() => setStatusFilter(key)}
                >
                  {label}
                </Button>
              ))}
            </div>

            {filteredEntries.length === 0 ? (
              <div className="contributions-empty mt-4">
                <CalendarDays size={22} />
                <p>
                  {employmentEntries.length === 0
                    ? `Nenhum lançamento da folha em ${formatMonthLabel(selectedMonth)}. Adicione salário, adiantamento, hora extra, adicional noturno ou desconto.`
                    : "Nenhum lançamento com este filtro de status."}
                </p>
              </div>
            ) : (
              <div className="contributions-list mt-3">
                {filteredEntries.map((entry) => {
                  const isDeduction = isPayrollDeductionType(entry.entry_type);
                  const linkedAccount = entry.account_id ? accountNames.get(entry.account_id) : null;
                  return (
                    <div className="contribution-row flex-wrap sm:flex-nowrap" key={entry.id}>
                      <span className={`transaction-icon ${isDeduction ? "expense" : "income"}`}>
                        <BriefcaseBusiness size={16} />
                      </span>
                      <div className="transaction-description min-w-0 flex-1">
                        <strong>
                          {entry.description}
                          <span className="ml-2 text-[11px] font-medium text-primary">
                            {STATUS_LABELS[entry.status]}
                          </span>
                        </strong>
                        <span>
                          {ENTRY_TYPE_LABELS[entry.entry_type]}
                          {entry.quantity != null ? ` · Qtd.: ${entry.quantity}` : ""}
                          {entry.due_date ? ` · Prev.: ${formatDateBr(entry.due_date)}` : ""}
                          {entry.paid_date ? ` · Pago: ${formatDateBr(entry.paid_date)}` : ""}
                          {linkedAccount ? ` · ${linkedAccount}` : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 ml-auto">
                        <strong
                          className={`text-sm tabular-nums ${
                            isDeduction ? "text-destructive" : "text-primary"
                          }`}
                        >
                          {isDeduction ? "− " : "+ "}
                          {formatBrl(entry.amount)}
                        </strong>
                        {entry.status === "expected" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Liquidar ${entry.description}`}
                            onClick={() => markSettledMutation.mutate(entry)}
                          >
                            <Check size={14} />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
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
                          onClick={() => setDeleteEntryTarget(entry)}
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
        </>
      )}

      <EmploymentConfigDialog
        open={configOpen}
        onOpenChange={setConfigOpen}
        editing={editingConfig}
        onCreated={(id) => setSelectedEmploymentId(id)}
      />

      {activeConfig && (
        <PayrollEntryDialog
          open={entryOpen}
          onOpenChange={setEntryOpen}
          config={activeConfig}
          defaultMonth={selectedMonth}
          editing={editingEntry}
          accounts={accounts}
        />
      )}

      <AlertDialog
        open={deleteConfigTarget !== null}
        onOpenChange={(open) => !open && setDeleteConfigTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir vínculo formal?</AlertDialogTitle>
            <AlertDialogDescription>
              O vínculo "{deleteConfigTarget?.employer_name || deleteConfigTarget?.role_title}" e
              todos os lançamentos da folha ligados a ele serão removidos. Essa ação não pode ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteConfigTarget && deleteConfigMutation.mutate(deleteConfigTarget.id)}
            >
              {deleteConfigMutation.isPending ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteEntryTarget !== null}
        onOpenChange={(open) => !open && setDeleteEntryTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamento da folha?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteEntryTarget?.description}" será removido permanentemente. Essa ação não pode
              ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteEntryTarget && deleteEntryMutation.mutate(deleteEntryTarget.id)}
            >
              {deleteEntryMutation.isPending ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EmploymentConfigDialog({
  open,
  onOpenChange,
  editing,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: EmploymentConfig | null;
  onCreated: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [employerName, setEmployerName] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [baseSalary, setBaseSalary] = useState("");
  const [nightBonus, setNightBonus] = useState("");
  const [overtimeRate, setOvertimeRate] = useState("");
  const [benefitsAmount, setBenefitsAmount] = useState("");
  const [defaultDiscounts, setDefaultDiscounts] = useState("");
  const [scheduleType, setScheduleType] = useState<ScheduleType>("12x36");
  const [referenceDate, setReferenceDate] = useState(todayIso);
  const [shiftPeriod, setShiftPeriod] = useState<ShiftPeriod>("day");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setEmployerName(editing?.employer_name ?? "");
    setRoleTitle(editing?.role_title ?? "");
    setBaseSalary(toInputDecimal(editing?.base_salary));
    setNightBonus(toInputDecimal(editing?.night_shift_bonus));
    setOvertimeRate(toInputDecimal(editing?.overtime_rate));
    setBenefitsAmount(toInputDecimal(editing?.benefits_amount));
    setDefaultDiscounts(toInputDecimal(editing?.default_discounts));
    setScheduleType(editing?.schedule_type ?? "12x36");
    setReferenceDate(editing?.schedule_reference_date ?? todayIso());
    setShiftPeriod(editing?.shift_period ?? "day");
    setError(null);
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!employerName.trim() && !roleTitle.trim()) {
        throw new Error("Informe pelo menos a empresa ou o cargo.");
      }
      const parseOpt = (val: string) =>
        val.trim() ? parseDecimalInput(val, { allowZero: true, maxDecimals: 2 }) : 0;

      const b = parseOpt(baseSalary);
      const n = parseOpt(nightBonus);
      const o = parseOpt(overtimeRate);
      const ben = parseOpt(benefitsAmount);
      const d = parseOpt(defaultDiscounts);

      if ([b, n, o, ben, d].some((v) => v === null)) {
        throw new Error("Verifique os valores monetários informados.");
      }
      if (!referenceDate) throw new Error("Informe uma data de referência para a escala.");

      const payload = {
        employer_name: employerName.trim(),
        role_title: roleTitle.trim(),
        base_salary: b!,
        night_shift_bonus: n!,
        overtime_rate: o!,
        benefits_amount: ben!,
        default_discounts: d!,
        schedule_type: scheduleType,
        schedule_reference_date: referenceDate,
        shift_period: shiftPeriod,
        is_active: editing?.is_active ?? true,
      };
      if (editing) {
        await updateEmploymentConfig(editing.id, payload);
        return editing.id;
      }
      const created = await createEmploymentConfig(payload);
      return created.id;
    },
    onSuccess: (id) => {
      onOpenChange(false);
      onCreated(id);
      queryClient.invalidateQueries({ queryKey: ["employment_configs"] });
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
          <DialogTitle>{editing ? "Editar vínculo formal" : "Novo vínculo formal"}</DialogTitle>
          <DialogDescription>
            Todos os valores e tipos de escala são 100% personalizáveis.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="ec-employer">Empresa</Label>
              <Input
                id="ec-employer"
                value={employerName}
                onChange={(e) => setEmployerName(e.target.value)}
                placeholder="Ex.: Nome da empresa"
                maxLength={100}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="ec-role">Cargo</Label>
              <Input
                id="ec-role"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Ex.: Função exercida"
                maxLength={100}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="ec-base">Salário-base (R$)</Label>
              <Input
                id="ec-base"
                inputMode="decimal"
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="ec-night">Adicional noturno (R$)</Label>
              <Input
                id="ec-night"
                inputMode="decimal"
                value={nightBonus}
                onChange={(e) => setNightBonus(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="ec-ot">Valor hora extra (R$/h)</Label>
              <Input
                id="ec-ot"
                inputMode="decimal"
                value={overtimeRate}
                onChange={(e) => setOvertimeRate(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="ec-ben">Benefícios (R$)</Label>
              <Input
                id="ec-ben"
                inputMode="decimal"
                value={benefitsAmount}
                onChange={(e) => setBenefitsAmount(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="ec-disc">Descontos padrão (R$)</Label>
            <Input
              id="ec-disc"
              inputMode="decimal"
              value={defaultDiscounts}
              onChange={(e) => setDefaultDiscounts(e.target.value)}
              placeholder="0,00"
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="ec-schedule">Escala</Label>
              <select
                id="ec-schedule"
                className="native-select"
                value={scheduleType}
                onChange={(e) => setScheduleType(e.target.value as ScheduleType)}
              >
                <option value="12x36">12×36</option>
                <option value="5x2">5×2</option>
                <option value="6x1">6×1</option>
                <option value="custom">Personalizada</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="ec-period">Turno</Label>
              <select
                id="ec-period"
                className="native-select"
                value={shiftPeriod}
                onChange={(e) => setShiftPeriod(e.target.value as ShiftPeriod)}
              >
                <option value="day">Diurno</option>
                <option value="night">Noturno</option>
                <option value="mixed">Misto</option>
              </select>
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="ec-ref-date">Data de um dia trabalhado (referência)</Label>
            <Input
              id="ec-ref-date"
              type="date"
              value={referenceDate}
              onChange={(e) => setReferenceDate(e.target.value)}
              required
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
              {mutation.isPending ? "Salvando..." : editing ? "Salvar vínculo" : "Cadastrar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PayrollEntryDialog({
  open,
  onOpenChange,
  config,
  defaultMonth,
  editing,
  accounts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: EmploymentConfig;
  defaultMonth: string;
  editing: PayrollEntry | null;
  accounts: Array<{ id: string; name: string }>;
}) {
  const queryClient = useQueryClient();
  const [referenceMonth, setReferenceMonth] = useState(defaultMonth);
  const [entryType, setEntryType] = useState<PayrollEntryType>("salary");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [paidDate, setPaidDate] = useState("");
  const [status, setStatus] = useState<PayrollEntryStatus>("expected");
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setReferenceMonth(editing?.reference_month ?? defaultMonth);
    setEntryType(editing?.entry_type ?? "salary");
    setDescription(editing?.description ?? "");
    setQuantity(toInputDecimal(editing?.quantity));
    setAmount(toInputDecimal(editing?.amount));
    setDueDate(editing?.due_date ?? "");
    setPaidDate(editing?.paid_date ?? "");
    setStatus(editing?.status ?? "expected");
    setAccountId(editing?.account_id ?? "");
    setNotes(editing?.notes ?? "");
    setError(null);
  }

  function handleAutoOvertime() {
    const qty = parseDecimalInput(quantity, { maxDecimals: 2 });
    if (qty !== null && config.overtime_rate > 0) {
      const total = Math.round(qty * config.overtime_rate * 100) / 100;
      setAmount(String(total).replace(".", ","));
    }
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!/^\d{4}-\d{2}$/.test(referenceMonth)) throw new Error("Selecione um mês válido.");
      if (!description.trim()) throw new Error("Informe uma descrição.");
      const parsedAmount = parseDecimalInput(amount, { maxDecimals: 2 });
      if (parsedAmount === null) throw new Error("Informe um valor maior que zero.");
      const parsedQty = quantity.trim()
        ? parseDecimalInput(quantity, { allowZero: true, maxDecimals: 2 })
        : null;
      if (quantity.trim() && parsedQty === null) throw new Error("Quantidade inválida.");

      const payload = {
        employment_id: config.id,
        reference_month: referenceMonth,
        entry_type: entryType,
        description: description.trim(),
        quantity: parsedQty,
        amount: parsedAmount,
        due_date: dueDate || null,
        paid_date: paidDate || null,
        status,
        account_id: accountId || null,
        notes: notes.trim() || null,
      };
      if (editing) await updatePayrollEntry(editing.id, payload);
      else await createPayrollEntry(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["payroll_entries"] });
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
          <DialogTitle>
            {editing ? "Editar lançamento da folha" : "Novo lançamento da folha"}
          </DialogTitle>
          <DialogDescription>
            Vínculo: {config.employer_name || config.role_title || "Emprego formal"}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="pr-month">Mês</Label>
              <Input
                id="pr-month"
                type="month"
                value={referenceMonth}
                onChange={(e) => setReferenceMonth(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="pr-type">Tipo</Label>
              <select
                id="pr-type"
                className="native-select"
                value={entryType}
                onChange={(e) => {
                  const next = e.target.value as PayrollEntryType;
                  setEntryType(next);
                  if (isPayrollDeductionType(next) && status === "received") {
                    setStatus("deducted");
                  }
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
            <Label htmlFor="pr-desc">Descrição</Label>
            <Input
              id="pr-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Salário líquido, Vale, 6h extras"
              maxLength={120}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="pr-qty">Quantidade (opcional, ex.: horas)</Label>
              <div className="flex gap-2">
                <Input
                  id="pr-qty"
                  inputMode="decimal"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="Ex.: 4,5"
                />
                {entryType === "overtime" && config.overtime_rate > 0 && (
                  <Button type="button" variant="outline" size="sm" onClick={handleAutoOvertime}>
                    Calcular
                  </Button>
                )}
              </div>
            </div>
            <div className="form-field">
              <Label htmlFor="pr-amount">Valor (R$)</Label>
              <Input
                id="pr-amount"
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
              <Label htmlFor="pr-status">Status</Label>
              <select
                id="pr-status"
                className="native-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as PayrollEntryStatus)}
              >
                <option value="expected">Previsto</option>
                <option value="received">Recebido</option>
                <option value="deducted">Descontado</option>
              </select>
            </div>
            {accounts.length > 0 && (
              <div className="form-field">
                <Label htmlFor="pr-account">Conta (opcional)</Label>
                <select
                  id="pr-account"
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

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="pr-due">Data prevista (opcional)</Label>
              <Input
                id="pr-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="pr-paid">Data efetiva (opcional)</Label>
              <Input
                id="pr-paid"
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
              />
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="pr-notes">Observações (opcional)</Label>
            <Textarea
              id="pr-notes"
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
              {mutation.isPending ? "Salvando..." : editing ? "Salvar" : "Adicionar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
