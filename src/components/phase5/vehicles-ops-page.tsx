import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bike,
  Car,
  Check,
  Gauge,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Wallet,
  Wrench,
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
  createVehicle,
  createVehicleCost,
  deleteVehicle,
  deleteVehicleCost,
  fetchVehicleCosts,
  fetchVehicles,
  updateVehicle,
  updateVehicleCost,
  type Vehicle,
  type VehicleCost,
} from "@/lib/phase5-api";
import {
  computeVehicleCostSummary,
  type VehicleCostCategory,
  type VehicleCostStatus,
  type VehicleCostType,
  type VehicleOwnershipType,
  type VehicleRentalPeriod,
  type VehicleType,
} from "@/lib/employmentAndVehicles";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  motorcycle: "Motocicleta",
  car: "Carro",
  other: "Outro",
};

const RENTAL_PERIOD_LABELS: Record<VehicleRentalPeriod, string> = {
  daily: "Diário",
  weekly: "Semanal",
  monthly: "Mensal",
};

const COST_CATEGORIES: {
  value: VehicleCostCategory;
  label: string;
  defaultType: VehicleCostType;
}[] = [
  { value: "rental", label: "Aluguel", defaultType: "fixed" },
  { value: "preventive_maintenance", label: "Manutenção preventiva", defaultType: "variable" },
  { value: "corrective_maintenance", label: "Manutenção corretiva", defaultType: "variable" },
  { value: "oil_change", label: "Troca de óleo", defaultType: "variable" },
  { value: "tires", label: "Pneus", defaultType: "variable" },
  { value: "parts", label: "Peças", defaultType: "variable" },
  { value: "insurance", label: "Seguro", defaultType: "fixed" },
  { value: "tax", label: "Impostos / IPVA", defaultType: "fixed" },
  { value: "wash", label: "Lavagem", defaultType: "variable" },
  { value: "other", label: "Outro custo", defaultType: "variable" },
];

function categoryLabel(cat: VehicleCostCategory) {
  return COST_CATEGORIES.find((c) => c.value === cat)?.label ?? "Outro custo";
}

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

function toInputDecimal(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value) || value === 0) return "";
  return String(value).replace(".", ",");
}

export function VehiclesOpsPage() {
  const queryClient = useQueryClient();
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIso);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | VehicleCostStatus>("all");

  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [deleteVehicleTarget, setDeleteVehicleTarget] = useState<Vehicle | null>(null);

  const [costOpen, setCostOpen] = useState(false);
  const [editingCost, setEditingCost] = useState<VehicleCost | null>(null);
  const [deleteCostTarget, setDeleteCostTarget] = useState<VehicleCost | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const vehiclesQuery = useQuery({
    queryKey: ["vehicles"],
    queryFn: fetchVehicles,
    enabled: isSupabaseConfigured,
  });

  const costsQuery = useQuery({
    queryKey: ["vehicle_costs"],
    queryFn: () => fetchVehicleCosts(),
    enabled: isSupabaseConfigured,
  });

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });

  const vehicles = vehiclesQuery.data ?? [];
  const allCosts = costsQuery.data ?? [];
  const accounts = accountsQuery.data ?? [];

  const vehicleNames = useMemo(() => new Map(vehicles.map((v) => [v.id, v.name])), [vehicles]);
  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const scopedCosts = useMemo(() => {
    if (selectedVehicleId === "all") return allCosts;
    return allCosts.filter((c) => c.vehicle_id === selectedVehicleId);
  }, [allCosts, selectedVehicleId]);

  const summary = useMemo(
    () =>
      computeVehicleCostSummary({
        costs: scopedCosts,
        referenceMonth: selectedMonth,
      }),
    [scopedCosts, selectedMonth],
  );

  const visibleCosts = useMemo(() => {
    if (statusFilter === "all") return scopedCosts;
    return scopedCosts.filter((c) => c.status === statusFilter);
  }, [scopedCosts, statusFilter]);

  const deleteVehicleMutation = useMutation({
    mutationFn: (id: string) => deleteVehicle(id),
    onSuccess: () => {
      setDeleteVehicleTarget(null);
      if (selectedVehicleId === deleteVehicleTarget?.id) setSelectedVehicleId("all");
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["vehicles"] });
      queryClient.invalidateQueries({ queryKey: ["vehicle_costs"] });
    },
    onError: (err: Error) => {
      setDeleteVehicleTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const deleteCostMutation = useMutation({
    mutationFn: (id: string) => deleteVehicleCost(id),
    onSuccess: () => {
      setDeleteCostTarget(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["vehicle_costs"] });
    },
    onError: (err: Error) => {
      setDeleteCostTarget(null);
      setActionError(friendlyErrorMessage(err));
    },
  });

  const markPaidMutation = useMutation({
    mutationFn: (cost: VehicleCost) =>
      updateVehicleCost(cost.id, {
        status: "paid",
        paid_date: todayIso(),
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["vehicle_costs"] });
    },
    onError: (err: Error) => setActionError(friendlyErrorMessage(err)),
  });

  const isLoading = vehiclesQuery.isLoading || costsQuery.isLoading;
  const loadError = vehiclesQuery.error ?? costsQuery.error;

  return (
    <div className="space-y-5">
      <PageHeading
        title="Veículos e custos operacionais"
        description="Gerencie veículos próprios ou alugados, aluguéis, manutenções e custos reais separados das despesas pessoais."
      >
        <input
          type="month"
          aria-label="Mês dos custos de veículos"
          className="native-select w-auto"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
        />
        <Button
          disabled={!isSupabaseConfigured}
          onClick={() => {
            setEditingVehicle(null);
            setVehicleOpen(true);
          }}
        >
          <Plus size={16} /> Novo veículo
        </Button>
      </PageHeading>

      {!isSupabaseConfigured && (
        <div className="panel empty-panel" role="alert">
          <Car size={36} />
          <h2>Conexão com o banco pendente</h2>
          <p>
            Configure <strong>VITE_SUPABASE_URL</strong> e <strong>VITE_SUPABASE_ANON_KEY</strong>{" "}
            para gerenciar seus veículos e custos operacionais.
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
          <Loader2 size={22} className="animate-spin" /> Carregando veículos e custos...
        </div>
      )}

      {isSupabaseConfigured && !isLoading && loadError && (
        <div className="panel empty-panel" role="alert">
          <Wrench size={34} />
          <h2>Não foi possível carregar veículos</h2>
          <p>{friendlyErrorMessage(loadError as Error)}</p>
          <p className="form-hint">
            Se as tabelas da Fase 5 ainda não foram criadas, execute{" "}
            <strong>supabase/migrations/004_phase5_employment_and_vehicles.sql</strong> no SQL Editor
            do Supabase.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void vehiclesQuery.refetch();
              void costsQuery.refetch();
            }}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {isSupabaseConfigured && !isLoading && !loadError && (
        <>
          {/* Indicadores */}
          <div className="stats-grid">
            <div className="stat-card featured">
              <div className="stat-top">
                <span>Custo no mês</span>
                <span className="stat-icon">
                  <Wrench size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(summary.monthlyTotal)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Fixo: {formatBrl(summary.monthlyFixed)} · Var.:{" "}
                  {formatBrl(summary.monthlyVariable)}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Custo acumulado</span>
                <span className="stat-icon">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(summary.accumulatedTotal)}</div>
              <div className="stat-bottom">
                <span className="trend-text">
                  Fixo: {formatBrl(summary.accumulatedFixed)} · Var.:{" "}
                  {formatBrl(summary.accumulatedVariable)}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Pendente de pagamento</span>
                <span className="stat-icon negative">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-value">{formatBrl(summary.pendingTotal)}</div>
              <div className="stat-bottom">
                <span className="trend-text">Pago: {formatBrl(summary.paidTotal)}</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top">
                <span>Custo médio por km</span>
                <span className="stat-icon">
                  <Gauge size={18} />
                </span>
              </div>
              <div className="stat-value">
                {summary.costPerKm !== null ? `${formatBrl(summary.costPerKm)}/km` : "—"}
              </div>
              <div className="stat-bottom">
                <span className="trend-text">
                  {summary.distanceKm !== null
                    ? `Baseado em ${summary.distanceKm.toLocaleString("pt-BR")} km`
                    : "Informe odômetro em 2+ custos"}
                </span>
              </div>
            </div>
          </div>

          {/* Lista de veículos */}
          <section className="panel">
            <SectionTitle title="Seus veículos" subtitle="Próprios ou alugados">
              <Button
                size="sm"
                onClick={() => {
                  setEditingVehicle(null);
                  setVehicleOpen(true);
                }}
              >
                <Plus size={14} /> Veículo
              </Button>
            </SectionTitle>

            {vehicles.length === 0 ? (
              <div className="contributions-empty mt-4">
                <Bike size={22} />
                <p>
                  Nenhum veículo cadastrado ainda. Cadastre sua moto, carro ou outro veículo para
                  controlar aluguel, manutenção e custos operacionais.
                </p>
              </div>
            ) : (
              <div className="space-y-3 mt-4">
                {vehicles.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={selectedVehicleId === "all" ? "default" : "outline"}
                      onClick={() => setSelectedVehicleId("all")}
                    >
                      Todos
                    </Button>
                    {vehicles.map((v) => (
                      <Button
                        key={v.id}
                        size="sm"
                        variant={selectedVehicleId === v.id ? "default" : "outline"}
                        onClick={() => setSelectedVehicleId(v.id)}
                      >
                        {v.name}
                      </Button>
                    ))}
                  </div>
                )}

                {vehicles.map((vehicle) => {
                  const Icon = vehicle.vehicle_type === "car" ? Car : Bike;
                  return (
                    <div
                      key={vehicle.id}
                      className="rounded-xl border border-border bg-background/50 p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="feature-icon">
                          <Icon size={20} />
                        </span>
                        <div className="min-w-0">
                          <strong className="text-sm block truncate">
                            {vehicle.name}
                            {vehicle.plate ? ` · ${vehicle.plate}` : ""}
                          </strong>
                          <span className="text-xs text-muted-foreground">
                            {VEHICLE_TYPE_LABELS[vehicle.vehicle_type]} ·{" "}
                            {vehicle.ownership_type === "rented"
                              ? `Alugado (${vehicle.rental_period ? RENTAL_PERIOD_LABELS[vehicle.rental_period] : "—"} · ${formatBrl(vehicle.rental_amount)})`
                              : "Próprio"}{" "}
                            · {vehicle.current_odometer_km.toLocaleString("pt-BR")} km
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 ml-auto">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedVehicleId(vehicle.id);
                            setEditingCost(null);
                            setCostOpen(true);
                          }}
                        >
                          <Plus size={14} /> Custo
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Editar ${vehicle.name}`}
                          onClick={() => {
                            setEditingVehicle(vehicle);
                            setVehicleOpen(true);
                          }}
                        >
                          <Pencil size={14} />
                        </Button>
                        <button
                          type="button"
                          className="icon-button subtle"
                          aria-label={`Excluir ${vehicle.name}`}
                          onClick={() => setDeleteVehicleTarget(vehicle)}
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

          {/* Custos operacionais */}
          <section className="panel">
            <SectionTitle
              title="Aluguel e custos operacionais"
              subtitle="Manutenções preventivas/corretivas, óleo, pneus, peças, seguro e impostos"
            >
              <Button
                size="sm"
                disabled={vehicles.length === 0}
                onClick={() => {
                  setEditingCost(null);
                  setCostOpen(true);
                }}
              >
                <Plus size={14} /> Registrar custo
              </Button>
            </SectionTitle>

            <div className="flex flex-wrap gap-2 mt-4">
              {(
                [
                  ["all", "Todos"],
                  ["pending", "Pendentes"],
                  ["paid", "Pagos"],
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

            {visibleCosts.length === 0 ? (
              <div className="contributions-empty mt-4">
                <Wrench size={22} />
                <p>
                  {vehicles.length === 0
                    ? "Cadastre um veículo primeiro para registrar custos operacionais."
                    : "Nenhum custo registrado neste filtro."}
                </p>
              </div>
            ) : (
              <div className="contributions-list mt-3">
                {visibleCosts.map((cost) => {
                  const linkedVehicle = vehicleNames.get(cost.vehicle_id) ?? "Veículo";
                  const linkedAccount = cost.account_id ? accountNames.get(cost.account_id) : null;
                  return (
                    <div className="contribution-row flex-wrap sm:flex-nowrap" key={cost.id}>
                      <span className="transaction-icon expense">
                        <Wrench size={16} />
                      </span>
                      <div className="transaction-description min-w-0 flex-1">
                        <strong>
                          {cost.description}
                          <span
                            className={`ml-2 text-[11px] font-medium ${
                              cost.status === "paid" ? "text-primary" : "text-muted-foreground"
                            }`}
                          >
                            {cost.status === "paid" ? "Pago" : "Pendente"}
                          </span>
                        </strong>
                        <span>
                          {linkedVehicle} · {categoryLabel(cost.category)} ·{" "}
                          {cost.cost_type === "fixed" ? "Fixo" : "Variável"}
                          {cost.odometer_km != null
                            ? ` · ${cost.odometer_km.toLocaleString("pt-BR")} km`
                            : ""}
                          {cost.due_date ? ` · Venc.: ${formatDateBr(cost.due_date)}` : ""}
                          {cost.paid_date ? ` · Pago: ${formatDateBr(cost.paid_date)}` : ""}
                          {linkedAccount ? ` · ${linkedAccount}` : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 ml-auto">
                        <strong className="text-sm tabular-nums">{formatBrl(cost.amount)}</strong>
                        {cost.status === "pending" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Marcar ${cost.description} como pago`}
                            onClick={() => markPaidMutation.mutate(cost)}
                          >
                            <Check size={14} />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Editar ${cost.description}`}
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
                          aria-label={`Excluir ${cost.description}`}
                          onClick={() => setDeleteCostTarget(cost)}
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

      <VehicleDialog open={vehicleOpen} onOpenChange={setVehicleOpen} editing={editingVehicle} />

      {vehicles.length > 0 && (
        <VehicleCostDialog
          open={costOpen}
          onOpenChange={setCostOpen}
          vehicles={vehicles}
          accounts={accounts}
          defaultVehicleId={
            selectedVehicleId !== "all" ? selectedVehicleId : vehicles[0]!.id
          }
          editing={editingCost}
        />
      )}

      <AlertDialog
        open={deleteVehicleTarget !== null}
        onOpenChange={(open) => !open && setDeleteVehicleTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir veículo?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteVehicleTarget?.name}" e todos os custos operacionais associados serão
              removidos. Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() =>
                deleteVehicleTarget && deleteVehicleMutation.mutate(deleteVehicleTarget.id)
              }
            >
              {deleteVehicleMutation.isPending ? "Excluindo..." : "Excluir"}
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
            <AlertDialogTitle>Excluir custo operacional?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteCostTarget?.description}" será removido permanentemente. Essa ação não pode ser
              desfeita.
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
    </div>
  );
}

function VehicleDialog({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Vehicle | null;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [vehicleType, setVehicleType] = useState<VehicleType>("motorcycle");
  const [plate, setPlate] = useState("");
  const [ownershipType, setOwnershipType] = useState<VehicleOwnershipType>("owned");
  const [rentalPeriod, setRentalPeriod] = useState<VehicleRentalPeriod>("weekly");
  const [rentalAmount, setRentalAmount] = useState("");
  const [odometer, setOdometer] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setName(editing?.name ?? "");
    setVehicleType(editing?.vehicle_type ?? "motorcycle");
    setPlate(editing?.plate ?? "");
    setOwnershipType(editing?.ownership_type ?? "owned");
    setRentalPeriod(editing?.rental_period ?? "weekly");
    setRentalAmount(toInputDecimal(editing?.rental_amount));
    setOdometer(toInputDecimal(editing?.current_odometer_km));
    setNotes(editing?.notes ?? "");
    setError(null);
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Dê um nome para o veículo.");
      const parsedOdo = odometer.trim()
        ? parseDecimalInput(odometer, { allowZero: true, maxDecimals: 2 })
        : 0;
      const parsedRental =
        ownershipType === "rented" && rentalAmount.trim()
          ? parseDecimalInput(rentalAmount, { allowZero: true, maxDecimals: 2 })
          : 0;
      if (parsedOdo === null) throw new Error("Odômetro inválido.");
      if (parsedRental === null) throw new Error("Valor de aluguel inválido.");

      const payload = {
        name: name.trim(),
        vehicle_type: vehicleType,
        plate: plate.trim() || null,
        ownership_type: ownershipType,
        rental_period: ownershipType === "rented" ? rentalPeriod : null,
        rental_amount: ownershipType === "rented" ? parsedRental : 0,
        current_odometer_km: parsedOdo,
        is_active: editing?.is_active ?? true,
        notes: notes.trim() || null,
      };
      if (editing) await updateVehicle(editing.id, payload);
      else await createVehicle(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["vehicles"] });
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
          <DialogTitle>{editing ? "Editar veículo" : "Novo veículo"}</DialogTitle>
          <DialogDescription>
            Cadastre veículos próprios ou alugados para trabalho ou uso geral.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="v-name">Nome / modelo</Label>
              <Input
                id="v-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: CG 160, Onix, Factor"
                maxLength={80}
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="v-type">Tipo</Label>
              <select
                id="v-type"
                className="native-select"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType)}
              >
                <option value="motorcycle">Motocicleta</option>
                <option value="car">Carro</option>
                <option value="other">Outro</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="v-plate">Placa (opcional)</Label>
              <Input
                id="v-plate"
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                placeholder="ABC-1D23"
                maxLength={15}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="v-odo">Odômetro atual (km)</Label>
              <Input
                id="v-odo"
                inputMode="decimal"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                placeholder="0"
              />
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="v-own">Modalidade</Label>
            <select
              id="v-own"
              className="native-select"
              value={ownershipType}
              onChange={(e) => setOwnershipType(e.target.value as VehicleOwnershipType)}
            >
              <option value="owned">Próprio</option>
              <option value="rented">Alugado</option>
            </select>
          </div>

          {ownershipType === "rented" && (
            <div className="form-row">
              <div className="form-field">
                <Label htmlFor="v-rperiod">Período do aluguel</Label>
                <select
                  id="v-rperiod"
                  className="native-select"
                  value={rentalPeriod}
                  onChange={(e) => setRentalPeriod(e.target.value as VehicleRentalPeriod)}
                >
                  <option value="daily">Diário</option>
                  <option value="weekly">Semanal</option>
                  <option value="monthly">Mensal</option>
                </select>
              </div>
              <div className="form-field">
                <Label htmlFor="v-ramount">Valor do aluguel (R$)</Label>
                <Input
                  id="v-ramount"
                  inputMode="decimal"
                  value={rentalAmount}
                  onChange={(e) => setRentalAmount(e.target.value)}
                  placeholder="0,00"
                />
              </div>
            </div>
          )}

          <div className="form-field">
            <Label htmlFor="v-notes">Observações (opcional)</Label>
            <Textarea
              id="v-notes"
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
              {mutation.isPending ? "Salvando..." : editing ? "Salvar" : "Cadastrar veículo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function VehicleCostDialog({
  open,
  onOpenChange,
  vehicles,
  accounts,
  defaultVehicleId,
  editing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicles: Vehicle[];
  accounts: Array<{ id: string; name: string }>;
  defaultVehicleId: string;
  editing: VehicleCost | null;
}) {
  const queryClient = useQueryClient();
  const [vehicleId, setVehicleId] = useState(defaultVehicleId);
  const [category, setCategory] = useState<VehicleCostCategory>("rental");
  const [costType, setCostType] = useState<VehicleCostType>("fixed");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [odometerKm, setOdometerKm] = useState("");
  const [dueDate, setDueDate] = useState(todayIso);
  const [paidDate, setPaidDate] = useState("");
  const [status, setStatus] = useState<VehicleCostStatus>("pending");
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function hydrate() {
    setVehicleId(editing?.vehicle_id ?? defaultVehicleId);
    setCategory(editing?.category ?? "rental");
    setCostType(editing?.cost_type ?? "fixed");
    setDescription(editing?.description ?? "");
    setAmount(toInputDecimal(editing?.amount));
    setOdometerKm(toInputDecimal(editing?.odometer_km));
    setDueDate(editing?.due_date ?? todayIso());
    setPaidDate(editing?.paid_date ?? "");
    setStatus(editing?.status ?? "pending");
    setAccountId(editing?.account_id ?? "");
    setNotes(editing?.notes ?? "");
    setError(null);
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!vehicleId) throw new Error("Selecione um veículo.");
      if (!description.trim()) throw new Error("Informe uma descrição.");
      const parsedAmount = parseDecimalInput(amount, { maxDecimals: 2 });
      if (parsedAmount === null) throw new Error("Informe um valor maior que zero.");
      const parsedOdo = odometerKm.trim()
        ? parseDecimalInput(odometerKm, { allowZero: true, maxDecimals: 2 })
        : null;
      if (odometerKm.trim() && parsedOdo === null) throw new Error("Odômetro inválido.");

      const payload = {
        vehicle_id: vehicleId,
        cost_type: costType,
        category,
        description: description.trim(),
        amount: parsedAmount,
        odometer_km: parsedOdo,
        due_date: dueDate || null,
        paid_date: status === "paid" ? paidDate || todayIso() : paidDate || null,
        status,
        account_id: accountId || null,
        notes: notes.trim() || null,
      };
      if (editing) await updateVehicleCost(editing.id, payload);
      else await createVehicleCost(payload);
    },
    onSuccess: () => {
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ["vehicle_costs"] });
      queryClient.invalidateQueries({ queryKey: ["vehicles"] });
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
            {editing ? "Editar custo operacional" : "Registrar custo operacional"}
          </DialogTitle>
          <DialogDescription>
            Custos operacionais ficam separados das despesas pessoais.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="vc-vehicle">Veículo</Label>
              <select
                id="vc-vehicle"
                className="native-select"
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="vc-cat">Categoria</Label>
              <select
                id="vc-cat"
                className="native-select"
                value={category}
                onChange={(e) => {
                  const next = e.target.value as VehicleCostCategory;
                  setCategory(next);
                  const found = COST_CATEGORIES.find((c) => c.value === next);
                  if (found) setCostType(found.defaultType);
                }}
              >
                {COST_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="vc-type">Natureza</Label>
              <select
                id="vc-type"
                className="native-select"
                value={costType}
                onChange={(e) => setCostType(e.target.value as VehicleCostType)}
              >
                <option value="fixed">Fixo</option>
                <option value="variable">Variável</option>
              </select>
            </div>
            <div className="form-field">
              <Label htmlFor="vc-status">Status</Label>
              <select
                id="vc-status"
                className="native-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as VehicleCostStatus)}
              >
                <option value="pending">Pendente</option>
                <option value="paid">Pago</option>
              </select>
            </div>
          </div>

          <div className="form-field">
            <Label htmlFor="vc-desc">Descrição</Label>
            <Input
              id="vc-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Aluguel semana 1, Troca de óleo 10W30"
              maxLength={120}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="vc-amount">Valor (R$)</Label>
              <Input
                id="vc-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
            <div className="form-field">
              <Label htmlFor="vc-odo">Odômetro (km, opcional)</Label>
              <Input
                id="vc-odo"
                inputMode="decimal"
                value={odometerKm}
                onChange={(e) => setOdometerKm(e.target.value)}
                placeholder="Ex.: 15400"
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <Label htmlFor="vc-due">Vencimento (opcional)</Label>
              <Input
                id="vc-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="form-field">
              <Label htmlFor="vc-paid">Data pagamento (opcional)</Label>
              <Input
                id="vc-paid"
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
              />
            </div>
          </div>

          {accounts.length > 0 && (
            <div className="form-field">
              <Label htmlFor="vc-acc">Conta (opcional)</Label>
              <select
                id="vc-acc"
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
            <Label htmlFor="vc-notes">Observações (opcional)</Label>
            <Textarea
              id="vc-notes"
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
              {mutation.isPending ? "Salvando..." : editing ? "Salvar" : "Registrar custo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
