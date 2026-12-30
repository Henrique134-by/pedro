import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bike,
  CheckCircle2,
  Fuel,
  Gauge,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  Wrench,
} from "lucide-react";
import { PageHeading, SectionTitle } from "@/components/shared/page-elements";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  createFuelEntry,
  createMotorcycle,
  createMotorcycleCost,
  deleteFuelEntry,
  deleteMotorcycle,
  deleteMotorcycleCost,
  fetchFuelEntries,
  fetchMotorcycleCosts,
  fetchMotorcycles,
  updateFuelEntry,
  updateMotorcycle,
  updateMotorcycleCost,
  type CostCategory,
  type CostStatus,
  type CostType,
  type FuelEntry,
  type Motorcycle,
  type MotorcycleCost,
  type OwnershipType,
  type RentalPeriod,
} from "@/lib/ops-api";
import { compareFuelPeriods, computeFuelMetrics } from "@/lib/deliveryMetrics";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

const COST_CATEGORIES: { value: CostCategory; label: string; defaultType: CostType }[] = [
  { value: "rental", label: "Aluguel", defaultType: "fixed" },
  { value: "oil_change", label: "Troca de óleo", defaultType: "variable" },
  { value: "tires", label: "Pneus", defaultType: "variable" },
  { value: "parts", label: "Peças", defaultType: "variable" },
  { value: "preventive_maintenance", label: "Manutenção preventiva", defaultType: "variable" },
  { value: "corrective_maintenance", label: "Manutenção corretiva", defaultType: "variable" },
  { value: "other", label: "Outro custo", defaultType: "variable" },
];

function categoryLabel(category: CostCategory) {
  return COST_CATEGORIES.find((c) => c.value === category)?.label ?? "Outro custo";
}

function formatDateBr(iso: string | null) {
  if (!iso) return "";
  return iso.slice(0, 10).split("-").reverse().join("/");
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split("-").map(Number);
  const d = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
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

function toInputNumber(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "";
  return String(value).replace(".", ",");
}

export function VehiclesFuelPage() {
  const queryClient = useQueryClient();
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIso);
  const [selectedMotoId, setSelectedMotoId] = useState<string>("all");
  const [actionError, setActionError] = useState<string | null>(null);

  // Dialog states
  const [motoOpen, setMotoOpen] = useState(false);
  const [editingMoto, setEditingMoto] = useState<Motorcycle | null>(null);
  const [deleteMotoTarget, setDeleteMotoTarget] = useState<Motorcycle | null>(null);

  const [costOpen, setCostOpen] = useState(false);
  const [editingCost, setEditingCost] = useState<MotorcycleCost | null>(null);
  const [deleteCostTarget, setDeleteCostTarget] = useState<MotorcycleCost | null>(null);

  const [fuelOpen, setFuelOpen] = useState(false);
  const [editingFuel, setEditingFuel] = useState<FuelEntry | null>(null);
  const [deleteFuelTarget, setDeleteFuelTarget] = useState<FuelEntry | null>(null);

  // Queries
  const motosQuery = useQuery({
    queryKey: ["motorcycles"],
    queryFn: fetchMotorcycles,
    enabled: isSupabaseConfigured,
  });
  const costsQuery = useQuery({
    queryKey: ["motorcycle_costs"],
    queryFn: fetchMotorcycleCosts,
    enabled: isSupabaseConfigured,
  });
  const fuelQuery = useQuery({
    queryKey: ["fuel_entries"],
    queryFn: fetchFuelEntries,
    enabled: isSupabaseConfigured,
  });

  const motorcycles = motosQuery.data ?? [];
  const allCosts = costsQuery.data ?? [];
  const allFuel = fuelQuery.data ?? [];

  const filteredCosts = useMemo(
    () =>
      selectedMotoId === "all"
        ? allCosts
        : allCosts.filter((c) => c.motorcycle_id === selectedMotoId),
    [allCosts, selectedMotoId],
  );
  const filteredFuel = useMemo(
    () =>
      selectedMotoId === "all"
        ? allFuel
        : allFuel.filter((f) => f.motorcycle_id === selectedMotoId),
    [allFuel, selectedMotoId],
  );

  const motoNames = useMemo(
    () => new Map(motorcycles.map((m) => [m.id, m.name])),
    [motorcycles],
  );

  const totalOdometer = useMemo(() => {
    const scope =
      selectedMotoId === "all"
        ? motorcycles
        : motorcycles.filter((m) => m.id === selectedMotoId);
    return scope.reduce((max, m) => Math.max(max, m.current_odometer_km), 0);
  }, [motorcycles, selectedMotoId]);

  const monthCosts = useMemo(
    () =>
      filteredCosts.filter((c) => {
        const refDate = c.paid_date ?? c.due_date ?? c.created_at.slice(0, 10);
        return refDate.slice(0, 7) === selectedMonth;
      }),
    [filteredCosts, selectedMonth],
  );

  const monthCostTotal = monthCosts.reduce((sum, c) => sum + c.amount, 0);
  const accumulatedCostTotal = filteredCosts.reduce((sum, c) => sum + c.amount, 0);
  const pendingCostTotal = filteredCosts
    .filter((c) => c.status === "pending")
    .reduce((sum, c) => sum + c.amount, 0);

  const previousMonth = shiftMonth(selectedMonth, -1);
  const overallFuelMetrics = useMemo(() => computeFuelMetrics(filteredFuel), [filteredFuel]);
  const periodComparison = useMemo(
    () => compareFuelPeriods(filteredFuel, selectedMonth, previousMonth),
    [filteredFuel, selectedMonth, previousMonth],
  );

  const monthFuelEntries = useMemo(
    () => filteredFuel.filter((f) => f.fueled_at.slice(0, 7) === selectedMonth),
    [filteredFuel, selectedMonth],
  );

  // Mutations
  const deleteMotoMutation = useMutation({
    mutationFn: (id: string) => deleteMotorcycle(id),
    onSuccess: (_d, deletedId) => {
      setDeleteMotoTarget(null);
      setActionError(null);
      if (selectedMotoId === deletedId) setSelectedMotoId("all");
      queryClient.invalidateQueries({ queryKey: ["motorcycles"] });
      queryClient.invalidateQueries({ queryKey: ["motorcycle_costs"] });
      queryClient.invalidateQueries({ queryKey: ["fuel_entries"] });
    },
    onError: (err: Error) => {
      setDeleteMotoTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const deleteCostMutation = useMutation({
    mutationFn: (id: string) => deleteMotorcycleCost(id),
    onSuccess: () => {
      setDeleteCostTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["motorcycle_costs"] });
    },
    onError: (err: Error) => {
      setDeleteCostTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const markCostPaidMutation = useMutation({
    mutationFn: (cost: MotorcycleCost) =>
      updateMotorcycleCost(cost.id, {
        status: cost.status === "paid" ? "pending" : "paid",
        paid_date: cost.status === "paid" ? null : todayIso(),
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["motorcycle_costs"] });
    },
    onError: (err: Error) => setActionError(friendlyErrorMessage(err)),
  });

  const deleteFuelMutation = useMutation({
    mutationFn: (id: string) => deleteFuelEntry(id),
    onSuccess: () => {
      setDeleteFuelTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["fuel_entries"] });
    },
    onError: (err: Error) => {
      setDeleteFuelTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const isLoading = motosQuery.isLoading || costsQuery.isLoading || fuelQuery.isLoading;
  const loadError = motosQuery.error ?? costsQuery.error ?? fuelQuery.error;

  return (
    <>
      <PageHeading
        title="Veículos"
        description="Gerencie sua motocicleta, custos de manutenção e consumo real de combustível."
      >
        <input
          type="month"
          aria-label="Mês de referência"
          className="native-select w-auto"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
        />
        {motorcycles.length > 1 && (
          <select
            aria-label="Filtrar motocicleta"
            className="native-select w-auto"
            value={selectedMotoId}
            onChange={(e) => setSelectedMotoId(e.target.value)}
          >
            <option value="all">Todas as motos</option>
            {motorcycles.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
      </PageHeading>

      {!isSupabaseConfigured && (
        <div className="panel empty-panel" role="alert">
          <Bike size={36} />
          <h2>Conexão com o banco pendente</h2>
          <p>
            Configure <strong>VITE_SUPABASE_URL</strong> e <strong>VITE_SUPABASE_ANON_KEY</strong>{" "}
            para gerenciar sua motocicleta e abastecimentos reais.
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
          <Loader2 size={22} className="animate-spin" /> Carregando veículos e abastecimentos...
        </div>
      )}

      {isSupabaseConfigured && !isLoading && loadError && (
        <div className="panel empty-panel" role="alert">
          <Bike size={34} />
          <h2>Não foi possível carregar os dados de veículos</h2>
          <p>{friendlyErrorMessage(loadError as Error)}</p>
          <p className="form-hint">
            Se as tabelas da Fase 3 ainda não foram criadas, execute{" "}
            <strong>supabase/migrations/002_phase3_professional_ops.sql</strong> no SQL Editor do
            Supabase.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void motosQuery.refetch();
              void costsQuery.refetch();
              void fuelQuery.refetch();
            }}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {isSupabaseConfigured && !isLoading && !loadError && (
        <Tabs defaultValue="motorcycle" className="space-y-5">
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="motorcycle" className="flex-1 sm:flex-none gap-2">
              <Bike size={15} /> Motocicleta e custos
            </TabsTrigger>
            <TabsTrigger value="fuel" className="flex-1 sm:flex-none gap-2">
              <Fuel size={15} /> Combustível inteligente
            </TabsTrigger>
          </TabsList>

          {/* ============ TAB 1: MOTOCICLETA & CUSTOS ============ */}
          <TabsContent value="motorcycle" className="space-y-5">
            {motorcycles.length === 0 ? (
              <section className="panel empty-panel">
                <Bike size={38} />
                <h2>Cadastre sua motocicleta</h2>
                <p>
                  Informe se ela é própria ou alugada e o odômetro atual para controlar custos fixos,
                  manutenção e consumo real de combustível.
                </p>
                <Button
                  onClick={() => {
                    setEditingMoto(null);
                    setMotoOpen(true);
                  }}
                >
                  <Plus size={17} /> Cadastrar moto
                </Button>
              </section>
            ) : (
              <>
                <div className="stats-grid">
                  <div className="stat-card featured">
                    <div className="stat-top">
                      <span>KM total atual</span>
                      <span className="stat-icon">
                        <Gauge size={18} />
                      </span>
                    </div>
                    <div className="stat-value">
                      {totalOdometer.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km
                    </div>
                    <div className="stat-bottom">
                      <span className="trend-text">Odômetro registrado</span>
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-top">
                      <span>Custo no mês</span>
                      <span className="stat-icon">
                        <Wallet size={18} />
                      </span>
                    </div>
                    <div className="stat-value">{formatBrl(monthCostTotal)}</div>
                    <div className="stat-bottom">
                      <span className="trend-text capitalize">
                        {formatMonthLabel(selectedMonth)}
                      </span>
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-top">
                      <span>Custo acumulado</span>
                      <span className="stat-icon">
                        <Wrench size={18} />
                      </span>
                    </div>
                    <div className="stat-value">{formatBrl(accumulatedCostTotal)}</div>
                    <div className="stat-bottom">
                      <span className="trend-text">{filteredCosts.length} lançamento(s)</span>
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-top">
                      <span>Em aberto</span>
                      <span className="stat-icon negative">
                        <TrendingDown size={18} />
                      </span>
                    </div>
                    <div className="stat-value">{formatBrl(pendingCostTotal)}</div>
                    <div className="stat-bottom">
                      <span className="trend-text">Custos pendentes</span>
                    </div>
                  </div>
                </div>

                <section className="panel">
                  <SectionTitle
                    title="Suas motocicletas"
                    subtitle="Cadastre veículos próprios ou alugados"
                  >
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingMoto(null);
                        setMotoOpen(true);
                      }}
                    >
                      <Plus size={15} /> Nova moto
                    </Button>
                  </SectionTitle>
                  <div className="space-y-3 mt-4">
                    {motorcycles.map((moto) => (
                      <div className="account-row" key={moto.id}>
                        <span className="feature-icon">
                          <Bike size={20} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <strong>
                            {moto.name}
                            {moto.plate ? ` · ${moto.plate}` : ""}
                          </strong>
                          <span>
                            {moto.ownership_type === "rented"
                              ? `Alugada · ${moto.rental_period === "weekly" ? "Semanal" : "Mensal"} (${formatBrl(moto.rental_amount)})`
                              : "Própria"}
                            {" · "}
                            {moto.current_odometer_km.toLocaleString("pt-BR")} km
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Editar ${moto.name}`}
                            onClick={() => {
                              setEditingMoto(moto);
                              setMotoOpen(true);
                            }}
                          >
                            <Pencil size={15} />
                          </Button>
                          <button
                            type="button"
                            className="icon-button subtle"
                            aria-label={`Excluir ${moto.name}`}
                            onClick={() => setDeleteMotoTarget(moto)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="panel">
                  <SectionTitle
                    title="Custos fixos e variáveis"
                    subtitle="Aluguel, óleo, pneus, peças e manutenções (exceto combustível)"
                  >
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingCost(null);
                        setCostOpen(true);
                      }}
                    >
                      <Plus size={15} /> Registrar custo
                    </Button>
                  </SectionTitle>

                  {filteredCosts.length === 0 ? (
                    <div className="contributions-empty">
                      <Wrench size={22} />
                      <p>Nenhum custo registrado ainda. Adicione aluguel ou manutenções reais.</p>
                    </div>
                  ) : (
                    <div className="contributions-list">
                      {filteredCosts.map((cost) => (
                        <div className="contribution-row flex-wrap sm:flex-nowrap" key={cost.id}>
                          <span
                            className={`transaction-icon ${cost.status === "paid" ? "income" : "expense"}`}
                          >
                            {cost.status === "paid" ? (
                              <CheckCircle2 size={16} />
                            ) : (
                              <Wrench size={16} />
                            )}
                          </span>
                          <div className="transaction-description min-w-0 flex-1">
                            <strong>
                              {cost.description}
                              <span className="ml-2 text-[11px] font-medium text-muted-foreground">
                                {cost.cost_type === "fixed" ? "Fixo" : "Variável"}
                              </span>
                            </strong>
                            <span>
                              {categoryLabel(cost.category)}
                              {motoNames.get(cost.motorcycle_id)
                                ? ` · ${motoNames.get(cost.motorcycle_id)}`
                                : ""}
                              {cost.due_date ? ` · venc. ${formatDateBr(cost.due_date)}` : ""}
                              {cost.odometer_km != null
                                ? ` · ${cost.odometer_km.toLocaleString("pt-BR")} km`
                                : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 ml-auto">
                            <strong className="text-sm tabular-nums">
                              {formatBrl(cost.amount)}
                            </strong>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={markCostPaidMutation.isPending}
                              onClick={() => markCostPaidMutation.mutate(cost)}
                            >
                              {cost.status === "paid" ? "Pago" : "Marcar pago"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Editar custo ${cost.description}`}
                              onClick={() => {
                                setEditingCost(cost);
                                setCostOpen(true);
                              }}
                            >
                              <Pencil size={14} />
                            </Button>
                            <button
                              type="button"
                              className="icon-button subtle"
                              aria-label={`Excluir custo ${cost.description}`}
                              onClick={() => setDeleteCostTarget(cost)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </TabsContent>

          {/* ============ TAB 2: COMBUSTÍVEL INTELIGENTE ============ */}
          <TabsContent value="fuel" className="space-y-5">
            <div className="stats-grid">
              <div className="stat-card featured">
                <div className="stat-top">
                  <span>Consumo médio real</span>
                  <span className="stat-icon">
                    <Gauge size={18} />
                  </span>
                </div>
                <div className="stat-value">
                  {overallFuelMetrics.avgKmPerLiter !== null
                    ? `${overallFuelMetrics.avgKmPerLiter.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 })} km/L`
                    : "—"}
                </div>
                <div className="stat-bottom">
                  <span className="trend-text">
                    {overallFuelMetrics.avgKmPerLiter !== null
                      ? `${overallFuelMetrics.totalKmCovered.toLocaleString("pt-BR")} km medidos`
                      : "Aguardando 2+ abastecimentos"}
                  </span>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-top">
                  <span>Custo por km</span>
                  <span className="stat-icon">
                    <Fuel size={18} />
                  </span>
                </div>
                <div className="stat-value">
                  {overallFuelMetrics.costPerKm !== null
                    ? `${formatBrl(overallFuelMetrics.costPerKm)}/km`
                    : "—"}
                </div>
                <div className="stat-bottom">
                  <span className="trend-text">
                    {overallFuelMetrics.costPerKm !== null
                      ? "Baseado no histórico real"
                      : "Sem histórico suficiente"}
                  </span>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-top">
                  <span>Gasto no mês</span>
                  <span className="stat-icon negative">
                    <Wallet size={18} />
                  </span>
                </div>
                <div className="stat-value">{formatBrl(periodComparison.current.totalSpent)}</div>
                <div className="stat-bottom">
                  <span className="trend-text capitalize">{formatMonthLabel(selectedMonth)}</span>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-top">
                  <span>Litros no mês</span>
                  <span className="stat-icon">
                    <TrendingUp size={18} />
                  </span>
                </div>
                <div className="stat-value">
                  {periodComparison.current.totalLiters.toLocaleString("pt-BR", {
                    maximumFractionDigits: 2,
                  })}{" "}
                  L
                </div>
                <div className="stat-bottom">
                  <span className="trend-text">
                    {monthFuelEntries.length} abastecimento(s)
                  </span>
                </div>
              </div>
            </div>

            <section className="panel">
              <SectionTitle
                title="Comparativo entre períodos"
                subtitle={`${formatMonthLabel(selectedMonth)} vs. ${formatMonthLabel(previousMonth)}`}
              />
              <div className="report-grid mt-4">
                <div>
                  <Gauge size={20} />
                  <span>Consumo ({formatMonthLabel(selectedMonth)})</span>
                  <strong>
                    {periodComparison.current.avgKmPerLiter !== null
                      ? `${periodComparison.current.avgKmPerLiter.toLocaleString("pt-BR")} km/L`
                      : "—"}
                  </strong>
                  <span className="text-xs text-muted-foreground">
                    {periodComparison.kmPerLiterDelta !== null
                      ? `${periodComparison.kmPerLiterDelta >= 0 ? "+" : ""}${periodComparison.kmPerLiterDelta.toLocaleString("pt-BR")} km/L vs. mês anterior`
                      : "Sem base anterior"}
                  </span>
                </div>
                <div>
                  <Fuel size={20} />
                  <span>Custo por km ({formatMonthLabel(selectedMonth)})</span>
                  <strong>
                    {periodComparison.current.costPerKm !== null
                      ? `${formatBrl(periodComparison.current.costPerKm)}/km`
                      : "—"}
                  </strong>
                  <span className="text-xs text-muted-foreground">
                    {periodComparison.costPerKmDelta !== null
                      ? `${periodComparison.costPerKmDelta >= 0 ? "+" : ""}${formatBrl(periodComparison.costPerKmDelta)}/km vs. mês anterior`
                      : "Sem base anterior"}
                  </span>
                </div>
                <div>
                  <Wallet size={20} />
                  <span>Gasto total ({formatMonthLabel(selectedMonth)})</span>
                  <strong>{formatBrl(periodComparison.current.totalSpent)}</strong>
                  <span className="text-xs text-muted-foreground">
                    {periodComparison.spentDelta !== null
                      ? `${periodComparison.spentDelta >= 0 ? "+" : ""}${formatBrl(periodComparison.spentDelta)} vs. mês anterior`
                      : `Anterior: ${formatBrl(periodComparison.previous.totalSpent)}`}
                  </span>
                </div>
              </div>
            </section>

            <section className="panel">
              <SectionTitle
                title="Histórico de abastecimentos"
                subtitle="O consumo real é calculado com odômetro crescente e tanque cheio"
              >
                <Button
                  size="sm"
                  disabled={motorcycles.length === 0}
                  onClick={() => {
                    setEditingFuel(null);
                    setFuelOpen(true);
                  }}
                >
                  <Plus size={15} /> Registrar abastecimento
                </Button>
              </SectionTitle>

              {motorcycles.length === 0 ? (
                <div className="contributions-empty">
                  <Bike size={22} />
                  <p>Cadastre uma motocicleta na primeira aba para registrar abastecimentos.</p>
                </div>
              ) : filteredFuel.length === 0 ? (
                <div className="contributions-empty">
                  <Fuel size={22} />
                  <p>
                    Nenhum abastecimento registrado ainda. Adicione pelo menos 2 com odômetro
                    crescente para calcular seu km/L real.
                  </p>
                </div>
              ) : (
                <div className="contributions-list">
                  {filteredFuel.map((entry) => {
                    const seg = overallFuelMetrics.segmentByEntryId[entry.id];
                    return (
                      <div className="contribution-row flex-wrap sm:flex-nowrap" key={entry.id}>
                        <span className="transaction-icon income">
                          <Fuel size={16} />
                        </span>
                        <div className="transaction-description min-w-0 flex-1">
                          <strong>
                            {entry.liters.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} L ·{" "}
                            {formatBrl(entry.total_amount)}
                            {entry.full_tank && (
                              <span className="ml-2 text-[11px] font-medium text-primary">
                                Tanque cheio
                              </span>
                            )}
                          </strong>
                          <span>
                            {formatDateBr(entry.fueled_at)} ·{" "}
                            {entry.odometer_km.toLocaleString("pt-BR")} km ·{" "}
                            {formatBrl(entry.price_per_liter)}/L
                            {seg
                              ? ` · ${seg.kmPerLiter.toLocaleString("pt-BR")} km/L (${formatBrl(seg.costPerKm)}/km)`
                              : ""}
                            {entry.notes ? ` · ${entry.notes}` : ""}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 ml-auto">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Editar abastecimento de ${formatDateBr(entry.fueled_at)}`}
                            onClick={() => {
                              setEditingFuel(entry);
                              setFuelOpen(true);
                            }}
                          >
                            <Pencil size={14} />
                          </Button>
                          <button
                            type="button"
                            className="icon-button subtle"
                            aria-label={`Excluir abastecimento de ${formatDateBr(entry.fueled_at)}`}
                            onClick={() => setDeleteFuelTarget(entry)}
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
          </TabsContent>
        </Tabs>
      )}

      {/* ============ DIALOGS ============ */}
      <MotorcycleDialog
        open={motoOpen}
        onOpenChange={setMotoOpen}
        editing={editingMoto}
      />

      <CostDialog
        open={costOpen}
        onOpenChange={setCostOpen}
        motorcycles={motorcycles}
        editing={editingCost}
        defaultMotoId={selectedMotoId !== "all" ? selectedMotoId : motorcycles[0]?.id ?? ""}
      />

      <FuelDialog
        open={fuelOpen}
        onOpenChange={setFuelOpen}
        motorcycles={motorcycles}
        editing={editingFuel}
        defaultMotoId={selectedMotoId !== "all" ? selectedMotoId : motorcycles[0]?.id ?? ""}
      />

      <AlertDialog
        open={deleteMotoTarget !== null}
        onOpenChange={(open) => !open && setDeleteMotoTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir motocicleta?</AlertDialogTitle>
            <AlertDialogDescription>
              A moto "{deleteMotoTarget?.name}", seus custos e seus abastecimentos serão removidos
              permanentemente. Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteMotoTarget && deleteMotoMutation.mutate(deleteMotoTarget.id)}
            >
              {deleteMotoMutation.isPending ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteCostTarget !== null}
        onOpenChange={(open) => !open && setDeleteCostTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir custo?</AlertDialogTitle>
            <AlertDialogDescription>
              O custo "{deleteCostTarget?.description}" será removido permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteCostTarget && deleteCostMutation.mutate(deleteCostTarget.id)}
            >
              {deleteCostMutation.isPending ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteFuelTarget !== null}
        onOpenChange={(open) => !open && setDeleteFuelTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir abastecimento?</AlertDialogTitle>
            <AlertDialogDescription>
              O registro será removido e o consumo médio será recalculado com os demais
              abastecimentos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteFuelTarget && deleteFuelMutation.mutate(deleteFuelTarget.id)}
            >
              {deleteFuelMutation.isPending ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// ============ MOTORCYCLE DIALOG ============

function MotorcycleDialog({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Motorcycle | null;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [plate, setPlate] = useState("");
  const [ownershipType, setOwnershipType] = useState<OwnershipType>("owned");
  const [rentalPeriod, setRentalPeriod] = useState<RentalPeriod>("weekly");
  const [rentalAmount, setRentalAmount] = useState("");
  const [odometer, setOdometer] = useState("");
  const [error, setError] = useState<string | null>(null);

  const init = () => {
    setName(editing?.name ?? "");
    setPlate(editing?.plate ?? "");
    setOwnershipType(editing?.ownership_type ?? "owned");
    setRentalPeriod(editing?.rental_period ?? "weekly");
    setRentalAmount(editing ? toInputNumber(editing.rental_amount) : "");
    setOdometer(editing ? toInputNumber(editing.current_odometer_km) : "0");
    setError(null);
  };

  const mutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Informe o nome ou modelo da motocicleta.");
      const parsedOdo = odometer.trim() === "" ? 0 : parseDecimalInput(odometer, { allowZero: true, maxDecimals: 2 });
      if (parsedOdo === null) throw new Error("Informe um odômetro válido.");
      const parsedRental =
        ownershipType === "rented"
          ? parseDecimalInput(rentalAmount, { allowZero: true, maxDecimals: 2 })
          : 0;
      if (ownershipType === "rented" && parsedRental === null) {
        throw new Error("Informe um valor de aluguel válido.");
      }

      const payload = {
        name: name.trim(),
        plate: plate.trim().toUpperCase() || null,
        ownership_type: ownershipType,
        rental_period: ownershipType === "rented" ? rentalPeriod : null,
        rental_amount: parsedRental ?? 0,
        current_odometer_km: parsedOdo,
      };
      if (editing) await updateMotorcycle(editing.id, payload);
      else await createMotorcycle(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["motorcycles"] });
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
      <DialogContent className="sm:max-w-md" onOpenAutoFocus={init}>
        <DialogHeader>
          <DialogTitle>{editing ? "Editar motocicleta" : "Cadastrar motocicleta"}</DialogTitle>
          <DialogDescription>
            Informe os dados da moto usada nas suas entregas e corridas.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="moto-name">Modelo / Nome</Label>
              <Input
                id="moto-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Honda CG 160"
                required
                maxLength={60}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="moto-plate">Placa (opcional)</Label>
              <Input
                id="moto-plate"
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                placeholder="ABC-1D23"
                maxLength={12}
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="moto-ownership">Tipo</Label>
              <select
                id="moto-ownership"
                className="native-select"
                value={ownershipType}
                onChange={(e) => setOwnershipType(e.target.value as OwnershipType)}
              >
                <option value="owned">Própria</option>
                <option value="rented">Alugada</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="moto-odo">Odômetro atual (km)</Label>
              <Input
                id="moto-odo"
                inputMode="decimal"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                placeholder="0"
              />
            </div>
          </div>
          {ownershipType === "rented" && (
            <div className="form-row">
              <div className="form-field">
                <Label htmlFor="moto-rental-period">Período do aluguel</Label>
                <select
                  id="moto-rental-period"
                  className="native-select"
                  value={rentalPeriod}
                  onChange={(e) => setRentalPeriod(e.target.value as RentalPeriod)}
                >
                  <option value="weekly">Semanal</option>
                  <option value="monthly">Mensal</option>
                </select>
              </div>
              <div className="form-field">
                <Label htmlFor="moto-rental-amount">Valor do aluguel (R$)</Label>
                <Input
                  id="moto-rental-amount"
                  inputMode="decimal"
                  value={rentalAmount}
                  onChange={(e) => setRentalAmount(e.target.value)}
                  placeholder="350,00"
                />
              </div>
            </div>
          )}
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
                  <Loader2 size={16} className="animate-spin" /> Salvando...
                </>
              ) : editing ? (
                "Salvar alterações"
              ) : (
                "Cadastrar"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============ COST DIALOG ============

function CostDialog({
  open,
  onOpenChange,
  motorcycles,
  editing,
  defaultMotoId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  motorcycles: Motorcycle[];
  editing: MotorcycleCost | null;
  defaultMotoId: string;
}) {
  const queryClient = useQueryClient();
  const [motoId, setMotoId] = useState(defaultMotoId);
  const [category, setCategory] = useState<CostCategory>("oil_change");
  const [costType, setCostType] = useState<CostType>("variable");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(todayIso);
  const [status, setStatus] = useState<CostStatus>("pending");
  const [odometer, setOdometer] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const init = () => {
    setMotoId(editing?.motorcycle_id ?? defaultMotoId ?? motorcycles[0]?.id ?? "");
    setCategory(editing?.category ?? "oil_change");
    setCostType(editing?.cost_type ?? "variable");
    setDescription(editing?.description ?? "");
    setAmount(editing ? toInputNumber(editing.amount) : "");
    setDueDate(editing?.due_date ?? todayIso());
    setStatus(editing?.status ?? "pending");
    setOdometer(editing?.odometer_km != null ? toInputNumber(editing.odometer_km) : "");
    setNotes(editing?.notes ?? "");
    setError(null);
  };

  const mutation = useMutation({
    mutationFn: async () => {
      if (!motoId) throw new Error("Selecione uma motocicleta.");
      if (!description.trim()) throw new Error("Descreva o custo.");
      const parsedAmount = parseDecimalInput(amount, { maxDecimals: 2 });
      if (parsedAmount === null) throw new Error("Informe um valor maior que zero.");
      const parsedOdo =
        odometer.trim() === ""
          ? null
          : parseDecimalInput(odometer, { allowZero: true, maxDecimals: 2 });
      if (odometer.trim() !== "" && parsedOdo === null) {
        throw new Error("Odômetro inválido.");
      }

      const payload = {
        motorcycle_id: motoId,
        cost_type: costType,
        category,
        description: description.trim(),
        amount: parsedAmount,
        due_date: dueDate || null,
        paid_date: status === "paid" ? editing?.paid_date ?? todayIso() : null,
        status,
        odometer_km: parsedOdo,
        notes: notes.trim() || null,
      };
      if (editing) await updateMotorcycleCost(editing.id, payload);
      else await createMotorcycleCost(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["motorcycle_costs"] });
      queryClient.invalidateQueries({ queryKey: ["motorcycles"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" onOpenAutoFocus={init}>
        <DialogHeader>
          <DialogTitle>{editing ? "Editar custo" : "Registrar custo da moto"}</DialogTitle>
          <DialogDescription>
            Controle aluguel, óleo, pneus, peças e manutenções (exceto combustível).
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
          <div className="form-field">
            <Label htmlFor="cost-moto">Motocicleta</Label>
            <select
              id="cost-moto"
              className="native-select"
              value={motoId}
              onChange={(e) => setMotoId(e.target.value)}
            >
              {motorcycles.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="cost-category">Categoria</Label>
              <select
                id="cost-category"
                className="native-select"
                value={category}
                onChange={(e) => {
                  const next = e.target.value as CostCategory;
                  setCategory(next);
                  const found = COST_CATEGORIES.find((c) => c.value === next);
                  if (found && !editing) setCostType(found.defaultType);
                }}
              >
                {COST_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="cost-type">Tipo</Label>
              <select
                id="cost-type"
                className="native-select"
                value={costType}
                onChange={(e) => setCostType(e.target.value as CostType)}
              >
                <option value="fixed">Fixo</option>
                <option value="variable">Variável</option>
              </select>
            </div>
          </div>
          <div className="form-field">
            <Label htmlFor="cost-desc">Descrição</Label>
            <Input
              id="cost-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Troca de óleo 10W30"
              required
              maxLength={100}
            />
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="cost-amount">Valor (R$)</Label>
              <Input
                id="cost-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="65,00"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="cost-due">Data / Vencimento</Label>
              <Input
                id="cost-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="cost-status">Status</Label>
              <select
                id="cost-status"
                className="native-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as CostStatus)}
              >
                <option value="pending">Pendente</option>
                <option value="paid">Pago</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="cost-odo">Odômetro (opcional)</Label>
              <Input
                id="cost-odo"
                inputMode="decimal"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                placeholder="12500"
              />
            </div>
          </div>
          <div className="form-field">
            <Label htmlFor="cost-notes">Observações (opcional)</Label>
            <Textarea
              id="cost-notes"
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
              {mutation.isPending ? "Salvando..." : editing ? "Salvar alterações" : "Registrar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============ FUEL DIALOG ============

function FuelDialog({
  open,
  onOpenChange,
  motorcycles,
  editing,
  defaultMotoId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  motorcycles: Motorcycle[];
  editing: FuelEntry | null;
  defaultMotoId: string;
}) {
  const queryClient = useQueryClient();
  const [motoId, setMotoId] = useState(defaultMotoId);
  const [fueledAt, setFueledAt] = useState(todayIso);
  const [liters, setLiters] = useState("");
  const [pricePerLiter, setPricePerLiter] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [odometer, setOdometer] = useState("");
  const [fullTank, setFullTank] = useState(true);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const init = () => {
    setMotoId(editing?.motorcycle_id ?? defaultMotoId ?? motorcycles[0]?.id ?? "");
    setFueledAt(editing?.fueled_at ?? todayIso());
    setLiters(editing ? toInputNumber(editing.liters) : "");
    setPricePerLiter(editing ? toInputNumber(editing.price_per_liter) : "");
    setTotalAmount(editing ? toInputNumber(editing.total_amount) : "");
    setOdometer(editing ? toInputNumber(editing.odometer_km) : "");
    setFullTank(editing?.full_tank ?? true);
    setNotes(editing?.notes ?? "");
    setError(null);
  };

  function syncTotal(nextLiters: string, nextPrice: string) {
    const l = parseDecimalInput(nextLiters, { maxDecimals: 3 });
    const p = parseDecimalInput(nextPrice, { maxDecimals: 3 });
    if (l !== null && p !== null) {
      setTotalAmount((l * p).toFixed(2).replace(".", ","));
    }
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!motoId) throw new Error("Selecione uma motocicleta.");
      if (!fueledAt) throw new Error("Informe a data do abastecimento.");
      const parsedLiters = parseDecimalInput(liters, { maxDecimals: 3 });
      const parsedPrice = parseDecimalInput(pricePerLiter, { maxDecimals: 3 });
      const parsedTotal = parseDecimalInput(totalAmount, { maxDecimals: 2 });
      const parsedOdo = parseDecimalInput(odometer, { maxDecimals: 2 });

      if (parsedLiters === null) throw new Error("Informe os litros (maior que zero).");
      if (parsedPrice === null) throw new Error("Informe o preço por litro (maior que zero).");
      if (parsedTotal === null) throw new Error("Informe o valor total (maior que zero).");
      if (parsedOdo === null) throw new Error("Informe o odômetro (maior que zero).");

      const payload = {
        motorcycle_id: motoId,
        fueled_at: fueledAt,
        liters: parsedLiters,
        price_per_liter: parsedPrice,
        total_amount: parsedTotal,
        odometer_km: parsedOdo,
        full_tank: fullTank,
        notes: notes.trim() || null,
      };
      if (editing) await updateFuelEntry(editing.id, payload);
      else await createFuelEntry(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["fuel_entries"] });
      queryClient.invalidateQueries({ queryKey: ["motorcycles"] });
    },
    onError: (err: Error) => setError(friendlyErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" onOpenAutoFocus={init}>
        <DialogHeader>
          <DialogTitle>
            {editing ? "Editar abastecimento" : "Registrar abastecimento"}
          </DialogTitle>
          <DialogDescription>
            Informe litros, preço por litro e odômetro para calcular seu consumo real (km/L).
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
              <Label htmlFor="fuel-moto">Motocicleta</Label>
              <select
                id="fuel-moto"
                className="native-select"
                value={motoId}
                onChange={(e) => setMotoId(e.target.value)}
              >
                {motorcycles.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="fuel-date">Data</Label>
              <Input
                id="fuel-date"
                type="date"
                value={fueledAt}
                onChange={(e) => setFueledAt(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="fuel-liters">Litros</Label>
              <Input
                id="fuel-liters"
                inputMode="decimal"
                value={liters}
                onChange={(e) => {
                  setLiters(e.target.value);
                  syncTotal(e.target.value, pricePerLiter);
                }}
                placeholder="10,5"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="fuel-price">Preço/L (R$)</Label>
              <Input
                id="fuel-price"
                inputMode="decimal"
                value={pricePerLiter}
                onChange={(e) => {
                  setPricePerLiter(e.target.value);
                  syncTotal(liters, e.target.value);
                }}
                placeholder="5,99"
                required
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="fuel-total">Valor total (R$)</Label>
              <Input
                id="fuel-total"
                inputMode="decimal"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                placeholder="62,90"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="fuel-odo">Odômetro (km)</Label>
              <Input
                id="fuel-odo"
                inputMode="decimal"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                placeholder="12850"
                required
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              className="accent-primary"
              checked={fullTank}
              onChange={(e) => setFullTank(e.target.checked)}
            />
            Tanque cheio (recomendado para medir km/L exato)
          </label>
          <div className="form-field">
            <Label htmlFor="fuel-notes">Observações (opcional)</Label>
            <Input
              id="fuel-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Posto, aditivada..."
              maxLength={200}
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
              {mutation.isPending ? "Salvando..." : editing ? "Salvar alterações" : "Registrar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
