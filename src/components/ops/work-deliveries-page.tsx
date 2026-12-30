import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bike,
  CalendarDays,
  Clock,
  Fuel,
  Loader2,
  Pencil,
  Plus,
  Route,
  Sparkles,
  Trash2,
  TrendingUp,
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
import { friendlyErrorMessage } from "@/lib/finance-api";
import {
  createDeliveryPlatformEntry,
  createDeliveryShift,
  deleteDeliveryPlatformEntry,
  deleteDeliveryShift,
  fetchDeliveryPlatformEntries,
  fetchDeliveryShifts,
  fetchFuelEntries,
  fetchMotorcycles,
  updateDeliveryPlatformEntry,
  updateDeliveryShift,
  type DeliveryPlatformEntry,
  type DeliveryShift,
  type Motorcycle,
} from "@/lib/ops-api";
import {
  computeFuelMetrics,
  computeTrueProfitMetrics,
  estimateShiftFuelCost,
  type CostAllocationMethod,
  type DeliveryEntryStatus,
  type DeliveryPlatform,
} from "@/lib/deliveryMetrics";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

const ALLOCATION_LABELS: Record<CostAllocationMethod, string> = {
  proportional_km: "Proporcional por km",
  proportional_hours: "Proporcional por hora",
  equal_split: "Divisão igual",
};

const PLATFORM_LABELS: Record<DeliveryPlatform, string> = {
  ifood: "iFood",
  "99": "99",
  other: "Outra",
};

const STATUS_LABELS: Record<DeliveryEntryStatus, string> = {
  received: "Recebido",
  partial: "Parcial",
  pending: "Pendente",
};

function formatDateBr(iso: string) {
  return iso.slice(0, 10).split("-").reverse().join("/");
}

function formatMonthLabel(monthStr: string): string {
  const [y, m] = monthStr.split("-").map(Number);
  const date = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, 15));
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function currentMonthIso() {
  return new Date().toISOString().slice(0, 7);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function toInputNum(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v) || v === 0) return "";
  return String(v).replace(".", ",");
}

function calcHoursFromTimes(start: string, end: string): number | null {
  if (!start || !end) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => n == null || !Number.isFinite(n))) return null;
  let diff = (eh! * 60 + em!) - (sh! * 60 + sm!);
  if (diff < 0) diff += 24 * 60;
  return Math.round((diff / 60) * 100) / 100;
}

export function WorkDeliveriesPage() {
  const queryClient = useQueryClient();
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIso);
  const [actionError, setActionError] = useState<string | null>(null);

  // Dialog states
  const [shiftOpen, setShiftOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<DeliveryShift | null>(null);
  const [deleteShiftTarget, setDeleteShiftTarget] = useState<DeliveryShift | null>(null);

  const [entryOpen, setEntryOpen] = useState(false);
  const [entryShiftId, setEntryShiftId] = useState<string>("");
  const [editingEntry, setEditingEntry] = useState<DeliveryPlatformEntry | null>(null);
  const [deleteEntryTarget, setDeleteEntryTarget] = useState<DeliveryPlatformEntry | null>(null);

  // Queries
  const shiftsQuery = useQuery({
    queryKey: ["delivery_shifts"],
    queryFn: fetchDeliveryShifts,
    enabled: isSupabaseConfigured,
  });
  const entriesQuery = useQuery({
    queryKey: ["delivery_platform_entries"],
    queryFn: fetchDeliveryPlatformEntries,
    enabled: isSupabaseConfigured,
  });
  const motosQuery = useQuery({
    queryKey: ["motorcycles"],
    queryFn: fetchMotorcycles,
    enabled: isSupabaseConfigured,
  });
  const fuelQuery = useQuery({
    queryKey: ["fuel_entries"],
    queryFn: fetchFuelEntries,
    enabled: isSupabaseConfigured,
  });

  const allShifts = shiftsQuery.data ?? [];
  const allEntries = entriesQuery.data ?? [];
  const motorcycles = motosQuery.data ?? [];
  const fuelEntries = fuelQuery.data ?? [];

  const fuelMetrics = useMemo(() => computeFuelMetrics(fuelEntries), [fuelEntries]);

  const monthShifts = useMemo(
    () => allShifts.filter((s) => s.shift_date.slice(0, 7) === selectedMonth),
    [allShifts, selectedMonth],
  );
  const monthShiftIds = useMemo(() => new Set(monthShifts.map((s) => s.id)), [monthShifts]);
  const monthEntries = useMemo(
    () => allEntries.filter((e) => monthShiftIds.has(e.shift_id)),
    [allEntries, monthShiftIds],
  );

  const profit = useMemo(
    () => computeTrueProfitMetrics(monthShifts, monthEntries),
    [monthShifts, monthEntries],
  );

  const motoNames = useMemo(
    () => new Map(motorcycles.map((m) => [m.id, m.name])),
    [motorcycles],
  );

  const deleteShiftMutation = useMutation({
    mutationFn: (id: string) => deleteDeliveryShift(id),
    onSuccess: () => {
      setDeleteShiftTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["delivery_shifts"] });
      queryClient.invalidateQueries({ queryKey: ["delivery_platform_entries"] });
    },
    onError: (err: Error) => {
      setDeleteShiftTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const deleteEntryMutation = useMutation({
    mutationFn: (id: string) => deleteDeliveryPlatformEntry(id),
    onSuccess: () => {
      setDeleteEntryTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["delivery_platform_entries"] });
    },
    onError: (err: Error) => {
      setDeleteEntryTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const isLoading = shiftsQuery.isLoading || entriesQuery.isLoading;
  const loadError = shiftsQuery.error ?? entriesQuery.error;

  return (
    <>
      <PageHeading
        title="Trabalho"
        description="Jornadas de entregas (iFood e 99), rateio anti-duplicidade e Lucro Verdadeiro."
      >
        <input
          type="month"
          aria-label="Mês das jornadas"
          className="native-select w-auto"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
        />
        <Button
          disabled={!isSupabaseConfigured}
          onClick={() => {
            setEditingShift(null);
            setShiftOpen(true);
          }}
        >
          <Plus size={17} /> Nova jornada
        </Button>
      </PageHeading>

      {!isSupabaseConfigured && (
        <div className="panel empty-panel" role="alert">
          <Bike size={36} />
          <h2>Conexão com o banco pendente</h2>
          <p>
            Configure <strong>VITE_SUPABASE_URL</strong> e <strong>VITE_SUPABASE_ANON_KEY</strong>{" "}
            para registrar jornadas e calcular seu lucro real.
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
          <Loader2 size={22} className="animate-spin" /> Carregando jornadas e métricas...
        </div>
      )}

      {isSupabaseConfigured && !isLoading && loadError && (
        <div className="panel empty-panel" role="alert">
          <Bike size={34} />
          <h2>Não foi possível carregar as entregas</h2>
          <p>{friendlyErrorMessage(loadError as Error)}</p>
          <p className="form-hint">
            Se as tabelas da Fase 3 ainda não foram criadas, execute{" "}
            <strong>supabase/migrations/002_phase3_professional_ops.sql</strong> no SQL Editor do
            Supabase.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void shiftsQuery.refetch();
              void entriesQuery.refetch();
            }}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {isSupabaseConfigured && !isLoading && !loadError && (
        <div className="space-y-5">
          {/* ============ PAINEL DE LUCRO VERDADEIRO ============ */}
          <div className="stats-grid">
            <div className="stat-card featured">
              <div className="stat-top">
                <span>Lucro operacional</span>
                <span className="stat-icon">
                  <TrendingUp size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(profit.totals.operatingProfit)}</div>
              <div className="stat-bottom">
                <span className="trend-text">Bruto menos custos rateados</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Faturamento bruto</span>
                <span className="stat-icon">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(profit.totals.grossRevenue)}</div>
              <div className="stat-bottom">
                <span className="trend-text">Base + bônus + gorjetas</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Recebimentos</span>
                <span className="stat-icon">
                  <Sparkles size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(profit.totals.receivedAmount)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Pendente: {formatBrl(profit.totals.pendingAmount)}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Custos operacionais</span>
                <span className="stat-icon negative">
                  <Fuel size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(profit.totals.operatingCosts)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Comb.: {formatBrl(profit.totals.allocatedFuelCost)} · Fixo:{" "}
                  {formatBrl(profit.totals.allocatedFixedCost)}
                </span>
              </div>
            </div>
          </div>

          <div className="two-columns">
            <div className="stat-card">
              <div className="stat-top">
                <span>Lucro por hora</span>
                <span className="stat-icon">
                  <Clock size={18} />
                </span>
              </div>
              <div className="stat-value">
                {profit.totals.profitPerHour !== null
                  ? `${formatBrl(profit.totals.profitPerHour)}/h`
                  : "—"}
              </div>
              <div className="stat-bottom">
                <span className="trend-text">
                  {profit.totals.workedHours.toLocaleString("pt-BR")} h trabalhadas ·{" "}
                  {profit.totals.deliveriesCount} entrega(s)
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Lucro por km</span>
                <span className="stat-icon">
                  <Route size={18} />
                </span>
              </div>
              <div className="stat-value">
                {profit.totals.profitPerKm !== null
                  ? `${formatBrl(profit.totals.profitPerKm)}/km`
                  : "—"}
              </div>
              <div className="stat-bottom">
                <span className="trend-text">
                  {profit.totals.kmDriven.toLocaleString("pt-BR")} km rodados
                  {fuelMetrics.costPerKm !== null
                    ? ` · Consumo real: ${formatBrl(fuelMetrics.costPerKm)}/km`
                    : ""}
                </span>
              </div>
            </div>
          </div>

          {/* ============ COMPARATIVO iFood vs 99 ============ */}
          <section className="panel">
            <SectionTitle
              title="Comparativo por plataforma"
              subtitle={`Desempenho real em ${formatMonthLabel(selectedMonth)}`}
            />
            {monthEntries.length === 0 ? (
              <div className="contributions-empty">
                <Bike size={22} />
                <p>
                  Registre jornadas e lançamentos de iFood ou 99 para comparar faturamento, custos
                  rateados e lucro líquido.
                </p>
              </div>
            ) : (
              <div className="two-columns mt-4">
                {(["ifood", "99", "other"] as DeliveryPlatform[])
                  .filter((p) => p !== "other" || profit.byPlatform.other.entriesCount > 0)
                  .map((platform) => {
                    const stats = profit.byPlatform[platform];
                    return (
                      <div className="goal-card" key={platform}>
                        <div className="goal-heading">
                          <h3 className="text-base font-semibold">
                            {PLATFORM_LABELS[platform]}
                          </h3>
                          <span className="text-xs text-muted-foreground">
                            {stats.deliveriesCount} entrega(s)
                          </span>
                        </div>
                        <div className="information-row">
                          <span>Faturamento bruto</span>
                          <strong>{formatBrl(stats.grossRevenue)}</strong>
                        </div>
                        <div className="information-row">
                          <span>Custos atribuídos</span>
                          <strong>{formatBrl(stats.operatingCosts)}</strong>
                        </div>
                        <div className="information-row">
                          <span>Lucro operacional</span>
                          <strong className="text-primary">
                            {formatBrl(stats.operatingProfit)}
                          </strong>
                        </div>
                        <div className="information-row">
                          <span>Lucro / hora · Lucro / km</span>
                          <strong>
                            {stats.profitPerHour !== null
                              ? `${formatBrl(stats.profitPerHour)}/h`
                              : "—"}
                            {" · "}
                            {stats.profitPerKm !== null
                              ? `${formatBrl(stats.profitPerKm)}/km`
                              : "—"}
                          </strong>
                        </div>
                        <div className="panel-footnote">
                          {stats.workedHours.toLocaleString("pt-BR")} h ·{" "}
                          {stats.kmDriven.toLocaleString("pt-BR")} km · Recebido:{" "}
                          {formatBrl(stats.receivedAmount)}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>

          {/* ============ JORNADAS DO MÊS ============ */}
          <section className="panel">
            <SectionTitle
              title="Jornadas de trabalho"
              subtitle="Agrupe iFood e 99 na mesma jornada para ratear custos sem duplicidade"
            >
              <Button
                size="sm"
                onClick={() => {
                  setEditingShift(null);
                  setShiftOpen(true);
                }}
              >
                <Plus size={15} /> Nova jornada
              </Button>
            </SectionTitle>

            {monthShifts.length === 0 ? (
              <div className="contributions-empty">
                <CalendarDays size={22} />
                <p>
                  Nenhuma jornada registrada em {formatMonthLabel(selectedMonth)}. Crie sua primeira
                  jornada para começar a medir seu lucro real.
                </p>
              </div>
            ) : (
              <div className="space-y-4 mt-4">
                {monthShifts.map((shift) => {
                  const allocated = profit.byShiftId[shift.id] ?? [];
                  const totalShiftCosts = shift.shared_fuel_cost + shift.shared_fixed_cost;
                  return (
                    <div
                      key={shift.id}
                      className="rounded-xl border border-border bg-background/50 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <strong className="text-sm">
                              {formatDateBr(shift.shift_date)}
                            </strong>
                            <span className="text-[11px] text-muted-foreground">
                              {ALLOCATION_LABELS[shift.cost_allocation_method]}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {shift.total_km.toLocaleString("pt-BR")} km · Combustível:{" "}
                            {formatBrl(shift.shared_fuel_cost)} · Fixo:{" "}
                            {formatBrl(shift.shared_fixed_cost)} (Total:{" "}
                            {formatBrl(totalShiftCosts)})
                            {shift.motorcycle_id && motoNames.get(shift.motorcycle_id)
                              ? ` · ${motoNames.get(shift.motorcycle_id)}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEntryShiftId(shift.id);
                              setEditingEntry(null);
                              setEntryOpen(true);
                            }}
                          >
                            <Plus size={14} /> Plataforma
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Editar jornada de ${formatDateBr(shift.shift_date)}`}
                            onClick={() => {
                              setEditingShift(shift);
                              setShiftOpen(true);
                            }}
                          >
                            <Pencil size={14} />
                          </Button>
                          <button
                            type="button"
                            className="icon-button subtle"
                            aria-label={`Excluir jornada de ${formatDateBr(shift.shift_date)}`}
                            onClick={() => setDeleteShiftTarget(shift)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      {allocated.length === 0 ? (
                        <div className="contributions-empty">
                          <Bike size={18} />
                          <p>
                            Adicione iFood, 99 ou outra plataforma para distribuir os custos desta
                            jornada.
                          </p>
                        </div>
                      ) : (
                        <div className="contributions-list">
                          {allocated.map((item) => {
                            const fullEntry = allEntries.find((e) => e.id === item.entry.id);
                            return (
                              <div
                                className="contribution-row flex-wrap sm:flex-nowrap"
                                key={item.entry.id}
                              >
                                <span className="transaction-icon income">
                                  <Bike size={16} />
                                </span>
                                <div className="transaction-description min-w-0 flex-1">
                                  <strong>
                                    {PLATFORM_LABELS[item.entry.platform]} · Bruto{" "}
                                    {formatBrl(item.grossRevenue)}
                                    <span className="ml-2 text-[11px] font-medium text-primary">
                                      {STATUS_LABELS[item.entry.status]}
                                    </span>
                                  </strong>
                                  <span>
                                    {item.entry.deliveries_count} entregas ·{" "}
                                    {item.entry.worked_hours.toLocaleString("pt-BR")} h ·{" "}
                                    {item.entry.km_driven.toLocaleString("pt-BR")} km · Rateio:{" "}
                                    {formatBrl(item.operatingCosts)} (Comb.{" "}
                                    {formatBrl(item.allocatedFuelCost)} + Fixo{" "}
                                    {formatBrl(item.allocatedFixedCost)})
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 ml-auto">
                                  <div className="text-right">
                                    <strong className="text-sm text-primary tabular-nums block">
                                      {formatBrl(item.operatingProfit)}
                                    </strong>
                                    <span className="text-[11px] text-muted-foreground">
                                      lucro líq.
                                    </span>
                                  </div>
                                  {fullEntry && (
                                    <>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        aria-label={`Editar ${PLATFORM_LABELS[item.entry.platform]}`}
                                        onClick={() => {
                                          setEntryShiftId(shift.id);
                                          setEditingEntry(fullEntry);
                                          setEntryOpen(true);
                                        }}
                                      >
                                        <Pencil size={14} />
                                      </Button>
                                      <button
                                        type="button"
                                        className="icon-button subtle"
                                        aria-label={`Excluir ${PLATFORM_LABELS[item.entry.platform]}`}
                                        onClick={() => setDeleteEntryTarget(fullEntry)}
                                      >
                                        <Trash2 size={15} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ============ CONSOLIDAÇÃO DIÁRIA ============ */}
          {profit.daily.length > 0 && (
            <section className="panel">
              <SectionTitle
                title="Consolidação diária"
                subtitle="Resumo de cada dia trabalhado no mês"
              />
              <div className="contributions-list">
                {profit.daily.map((day) => (
                  <div className="contribution-row flex-wrap sm:flex-nowrap" key={day.date}>
                    <div className="transaction-description min-w-0 flex-1">
                      <strong>
                        {formatDateBr(day.date)} · {day.shiftsCount} jornada(s)
                      </strong>
                      <span>
                        Bruto: {formatBrl(day.grossRevenue)} · Custos:{" "}
                        {formatBrl(day.operatingCosts)} · {day.deliveriesCount} entregas ·{" "}
                        {day.workedHours.toLocaleString("pt-BR")} h ·{" "}
                        {day.kmDriven.toLocaleString("pt-BR")} km
                      </span>
                    </div>
                    <strong className="text-sm text-primary tabular-nums">
                      {formatBrl(day.operatingProfit)}
                    </strong>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ============ DIALOGS ============ */}
      <ShiftDialog
        open={shiftOpen}
        onOpenChange={setShiftOpen}
        motorcycles={motorcycles}
        fuelCostPerKm={fuelMetrics.costPerKm}
        editing={editingShift}
      />

      <PlatformEntryDialog
        open={entryOpen}
        onOpenChange={setEntryOpen}
        shiftId={entryShiftId}
        editing={editingEntry}
      />

      <AlertDialog
        open={deleteShiftTarget !== null}
        onOpenChange={(open) => !open && setDeleteShiftTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir jornada?</AlertDialogTitle>
            <AlertDialogDescription>
              A jornada de {deleteShiftTarget ? formatDateBr(deleteShiftTarget.shift_date) : ""} e
              todos os lançamentos de plataformas vinculados serão removidos permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteShiftTarget && deleteShiftMutation.mutate(deleteShiftTarget.id)}
            >
              {deleteShiftMutation.isPending ? "Excluindo..." : "Excluir"}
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
            <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              O lançamento será removido e os custos da jornada serão recalculados entre as demais
              plataformas.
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
    </>
  );
}

// ============ SHIFT DIALOG ============

function ShiftDialog({
  open,
  onOpenChange,
  motorcycles,
  fuelCostPerKm,
  editing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  motorcycles: Motorcycle[];
  fuelCostPerKm: number | null;
  editing: DeliveryShift | null;
}) {
  const queryClient = useQueryClient();
  const [shiftDate, setShiftDate] = useState(todayIso);
  const [motoId, setMotoId] = useState("");
  const [totalKm, setTotalKm] = useState("");
  const [fuelCost, setFuelCost] = useState("");
  const [fixedCost, setFixedCost] = useState("");
  const [method, setMethod] = useState<CostAllocationMethod>("proportional_km");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const init = () => {
    setShiftDate(editing?.shift_date ?? todayIso());
    setMotoId(editing?.motorcycle_id ?? motorcycles[0]?.id ?? "");
    setTotalKm(editing ? toInputNum(editing.total_km) : "");
    setFuelCost(editing ? toInputNum(editing.shared_fuel_cost) : "");
    setFixedCost(editing ? toInputNum(editing.shared_fixed_cost) : "");
    setMethod(editing?.cost_allocation_method ?? "proportional_km");
    setNotes(editing?.notes ?? "");
    setError(null);
  };

  function handleEstimateFuel() {
    const km = parseDecimalInput(totalKm, { maxDecimals: 2 });
    const est = km !== null ? estimateShiftFuelCost(km, fuelCostPerKm) : null;
    if (est !== null) {
      setFuelCost(est.toFixed(2).replace(".", ","));
    } else {
      setError("Informe os km da jornada (e tenha 2+ abastecimentos reais) para estimar.");
    }
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!shiftDate) throw new Error("Informe a data da jornada.");
      const parsedKm =
        totalKm.trim() === "" ? 0 : parseDecimalInput(totalKm, { allowZero: true, maxDecimals: 2 });
      const parsedFuel =
        fuelCost.trim() === ""
          ? 0
          : parseDecimalInput(fuelCost, { allowZero: true, maxDecimals: 2 });
      const parsedFixed =
        fixedCost.trim() === ""
          ? 0
          : parseDecimalInput(fixedCost, { allowZero: true, maxDecimals: 2 });

      if (parsedKm === null) throw new Error("KM inválido.");
      if (parsedFuel === null) throw new Error("Custo de combustível inválido.");
      if (parsedFixed === null) throw new Error("Custo fixo inválido.");

      const payload = {
        motorcycle_id: motoId || null,
        shift_date: shiftDate,
        total_km: parsedKm,
        shared_fuel_cost: parsedFuel,
        shared_fixed_cost: parsedFixed,
        cost_allocation_method: method,
        notes: notes.trim() || null,
      };
      if (editing) await updateDeliveryShift(editing.id, payload);
      else await createDeliveryShift(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["delivery_shifts"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" onOpenAutoFocus={init}>
        <DialogHeader>
          <DialogTitle>{editing ? "Editar jornada" : "Nova jornada"}</DialogTitle>
          <DialogDescription>
            Defina os custos compartilhados da jornada e como eles serão distribuídos entre as
            plataformas (sem duplicidade).
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            mutation.mutate();
          }}
          className="form-stack"
          noValidate
        >
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="shift-date">Data</Label>
              <Input
                id="shift-date"
                type="date"
                value={shiftDate}
                onChange={(e) => setShiftDate(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="shift-km">KM total da jornada</Label>
              <Input
                id="shift-km"
                inputMode="decimal"
                value={totalKm}
                onChange={(e) => setTotalKm(e.target.value)}
                placeholder="120"
              />
            </div>
          </div>
          {motorcycles.length > 0 && (
            <div className="form-field">
              <Label htmlFor="shift-moto">Motocicleta (opcional)</Label>
              <select
                id="shift-moto"
                className="native-select"
                value={motoId}
                onChange={(e) => setMotoId(e.target.value)}
              >
                <option value="">Sem moto vinculada</option>
                {motorcycles.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="shift-fuel">Combustível compartilhado (R$)</Label>
              <Input
                id="shift-fuel"
                inputMode="decimal"
                value={fuelCost}
                onChange={(e) => setFuelCost(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="shift-fixed">Custo fixo rateado (R$)</Label>
              <Input
                id="shift-fixed"
                inputMode="decimal"
                value={fixedCost}
                onChange={(e) => setFixedCost(e.target.value)}
                placeholder="0,00"
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="form-hint">
              {fuelCostPerKm !== null
                ? `Custo real: ${formatBrl(fuelCostPerKm)}/km`
                : "Sem consumo real ainda (adicione 2+ abastecimentos)"}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={fuelCostPerKm === null}
              onClick={handleEstimateFuel}
            >
              Estimar combustível
            </Button>
          </div>
          <div className="form-field">
            <Label htmlFor="shift-method">Método de rateio</Label>
            <select
              id="shift-method"
              className="native-select"
              value={method}
              onChange={(e) => setMethod(e.target.value as CostAllocationMethod)}
            >
              <option value="proportional_km">Proporcional por km</option>
              <option value="proportional_hours">Proporcional por hora</option>
              <option value="equal_split">Divisão igual</option>
            </select>
          </div>
          <div className="form-field">
            <Label htmlFor="shift-notes">Observações (opcional)</Label>
            <Textarea
              id="shift-notes"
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
              {mutation.isPending ? "Salvando..." : editing ? "Salvar alterações" : "Criar jornada"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============ PLATFORM ENTRY DIALOG ============

function PlatformEntryDialog({
  open,
  onOpenChange,
  shiftId,
  editing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shiftId: string;
  editing: DeliveryPlatformEntry | null;
}) {
  const queryClient = useQueryClient();
  const [platform, setPlatform] = useState<DeliveryPlatform>("ifood");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [workedHours, setWorkedHours] = useState("");
  const [deliveriesCount, setDeliveriesCount] = useState("");
  const [kmDriven, setKmDriven] = useState("");
  const [baseEarnings, setBaseEarnings] = useState("");
  const [bonus, setBonus] = useState("");
  const [tips, setTips] = useState("");
  const [amountReceived, setAmountReceived] = useState("");
  const [amountPending, setAmountPending] = useState("");
  const [status, setStatus] = useState<DeliveryEntryStatus>("received");
  const [error, setError] = useState<string | null>(null);

  const init = () => {
    setPlatform(editing?.platform ?? "ifood");
    setStartTime(editing?.start_time ?? "");
    setEndTime(editing?.end_time ?? "");
    setWorkedHours(editing ? toInputNum(editing.worked_hours) : "");
    setDeliveriesCount(editing ? String(editing.deliveries_count) : "");
    setKmDriven(editing ? toInputNum(editing.km_driven) : "");
    setBaseEarnings(editing ? toInputNum(editing.base_earnings) : "");
    setBonus(editing ? toInputNum(editing.bonus_incentives) : "");
    setTips(editing ? toInputNum(editing.tips) : "");
    setAmountReceived(editing ? toInputNum(editing.amount_received) : "");
    setAmountPending(editing ? toInputNum(editing.amount_pending) : "");
    setStatus(editing?.status ?? "received");
    setError(null);
  };

  function maybeAutoHours(nextStart: string, nextEnd: string) {
    const h = calcHoursFromTimes(nextStart, nextEnd);
    if (h !== null) setWorkedHours(String(h).replace(".", ","));
  }

  function fillReceivedFromGross() {
    const b = parseDecimalInput(baseEarnings, { allowZero: true, maxDecimals: 2 }) ?? 0;
    const bn = parseDecimalInput(bonus, { allowZero: true, maxDecimals: 2 }) ?? 0;
    const t = parseDecimalInput(tips, { allowZero: true, maxDecimals: 2 }) ?? 0;
    const total = b + bn + t;
    if (status === "received") {
      setAmountReceived(total.toFixed(2).replace(".", ","));
      setAmountPending("0,00");
    } else if (status === "pending") {
      setAmountReceived("0,00");
      setAmountPending(total.toFixed(2).replace(".", ","));
    }
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const targetShiftId = editing?.shift_id ?? shiftId;
      if (!targetShiftId) throw new Error("Jornada não selecionada.");

      const num = (raw: string, allowZero = true) =>
        raw.trim() === "" ? 0 : parseDecimalInput(raw, { allowZero, maxDecimals: 2 });

      const pHours = num(workedHours);
      const pKm = num(kmDriven);
      const pBase = num(baseEarnings);
      const pBonus = num(bonus);
      const pTips = num(tips);
      const pRec = num(amountReceived);
      const pPend = num(amountPending);
      const pCount = deliveriesCount.trim() === "" ? 0 : Number.parseInt(deliveriesCount, 10);

      if (pHours === null || pKm === null || pBase === null || pBonus === null || pTips === null) {
        throw new Error("Verifique os valores numéricos informados.");
      }
      if (pRec === null || pPend === null) {
        throw new Error("Valores recebido/pendente inválidos.");
      }
      if (!Number.isInteger(pCount) || pCount < 0) {
        throw new Error("Quantidade de entregas inválida.");
      }

      const payload = {
        platform,
        start_time: startTime || null,
        end_time: endTime || null,
        worked_hours: pHours,
        deliveries_count: pCount,
        km_driven: pKm,
        base_earnings: pBase,
        bonus_incentives: pBonus,
        tips: pTips,
        amount_received: pRec,
        amount_pending: pPend,
        status,
      };
      if (editing) await updateDeliveryPlatformEntry(editing.id, payload);
      else await createDeliveryPlatformEntry({ shift_id: targetShiftId, ...payload });
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["delivery_platform_entries"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto" onOpenAutoFocus={init}>
        <DialogHeader>
          <DialogTitle>
            {editing ? "Editar lançamento de plataforma" : "Adicionar plataforma na jornada"}
          </DialogTitle>
          <DialogDescription>
            Informe ganhos, bônus, gorjetas, entregas, horas e km específicos desta plataforma.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            mutation.mutate();
          }}
          className="form-stack"
          noValidate
        >
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="entry-platform">Plataforma</Label>
              <select
                id="entry-platform"
                className="native-select"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as DeliveryPlatform)}
              >
                <option value="ifood">iFood</option>
                <option value="99">99</option>
                <option value="other">Outra</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="entry-status">Status de recebimento</Label>
              <select
                id="entry-status"
                className="native-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as DeliveryEntryStatus)}
              >
                <option value="received">Recebido</option>
                <option value="partial">Parcial</option>
                <option value="pending">Pendente</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="entry-start">Início (opcional)</Label>
              <Input
                id="entry-start"
                type="time"
                value={startTime}
                onChange={(e) => {
                  setStartTime(e.target.value);
                  maybeAutoHours(e.target.value, endTime);
                }}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="entry-end">Fim (opcional)</Label>
              <Input
                id="entry-end"
                type="time"
                value={endTime}
                onChange={(e) => {
                  setEndTime(e.target.value);
                  maybeAutoHours(startTime, e.target.value);
                }}
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="entry-hours">Horas trabalhadas</Label>
              <Input
                id="entry-hours"
                inputMode="decimal"
                value={workedHours}
                onChange={(e) => setWorkedHours(e.target.value)}
                placeholder="4,5"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="entry-deliveries">Nº de entregas</Label>
              <Input
                id="entry-deliveries"
                inputMode="numeric"
                value={deliveriesCount}
                onChange={(e) => setDeliveriesCount(e.target.value)}
                placeholder="12"
              />
            </div>
          </div>
          <div className="form-field">
            <Label htmlFor="entry-km">KM rodados nesta plataforma</Label>
            <Input
              id="entry-km"
              inputMode="decimal"
              value={kmDriven}
              onChange={(e) => setKmDriven(e.target.value)}
              placeholder="65"
            />
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="entry-base">Ganho base (R$)</Label>
              <Input
                id="entry-base"
                inputMode="decimal"
                value={baseEarnings}
                onChange={(e) => setBaseEarnings(e.target.value)}
                placeholder="120,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="entry-bonus">Bônus / incentivos (R$)</Label>
              <Input
                id="entry-bonus"
                inputMode="decimal"
                value={bonus}
                onChange={(e) => setBonus(e.target.value)}
                placeholder="20,00"
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="entry-tips">Gorjetas (R$)</Label>
              <Input
                id="entry-tips"
                inputMode="decimal"
                value={tips}
                onChange={(e) => setTips(e.target.value)}
                placeholder="10,00"
              />
            </div>
            <div className="form-field justify-end">
              <Button type="button" variant="outline" size="sm" onClick={fillReceivedFromGross}>
                Preencher pelo total bruto
              </Button>
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="entry-received">Valor recebido (R$)</Label>
              <Input
                id="entry-received"
                inputMode="decimal"
                value={amountReceived}
                onChange={(e) => setAmountReceived(e.target.value)}
                placeholder="0,00"
              />
            </div>
            <div className="form-field">
              <Label htmlFor="entry-pending">Valor pendente (R$)</Label>
              <Input
                id="entry-pending"
                inputMode="decimal"
                value={amountPending}
                onChange={(e) => setAmountPending(e.target.value)}
                placeholder="0,00"
              />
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
              {mutation.isPending ? "Salvando..." : editing ? "Salvar alterações" : "Adicionar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
