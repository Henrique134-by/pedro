import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { LineChart as LineChartIcon, Save, Trash2 } from "lucide-react";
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
  createFinancialScenario,
  deleteFinancialScenario,
  fetchFinancialScenarios,
  type FinancialScenario,
} from "@/lib/phase6-api";
import { simulateScenarios } from "@/lib/financialPlanning";
import { formatBrl, parseDecimalInput } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase";

export function ScenarioSimulatorPanel() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [initialBalance, setInitialBalance] = useState("");
  const [baseSaving, setBaseSaving] = useState("500");
  const [incomeDelta, setIncomeDelta] = useState("0");
  const [expenseDelta, setExpenseDelta] = useState("0");
  const [monthsHorizon, setMonthsHorizon] = useState("12");
  const [annualYield, setAnnualYield] = useState("10");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FinancialScenario | null>(null);

  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: fetchAccounts,
    enabled: isSupabaseConfigured,
  });

  const scenariosQuery = useQuery({
    queryKey: ["financial_scenarios"],
    queryFn: fetchFinancialScenarios,
    enabled: isSupabaseConfigured,
  });

  const realTotalReais = useMemo(
    () =>
      (accountsQuery.data ?? []).reduce((sum, a) => sum + (Number(a.current_balance) || 0), 0) /
      100,
    [accountsQuery.data],
  );

  const sim = useMemo(
    () =>
      simulateScenarios({
        initialBalance: parseDecimalInput(initialBalance, { allowZero: true, maxDecimals: 2 }) ?? 0,
        baseMonthlySaving: parseDecimalInput(baseSaving, { allowZero: true, maxDecimals: 2 }) ?? 0,
        monthlyIncomeDelta:
          parseDecimalInput(incomeDelta, { allowZero: true, maxDecimals: 2 }) ?? 0,
        monthlyExpenseDelta:
          parseDecimalInput(expenseDelta, { allowZero: true, maxDecimals: 2 }) ?? 0,
        monthsHorizon: Number.parseInt(monthsHorizon, 10) || 12,
        annualYieldRate: parseDecimalInput(annualYield, { allowZero: true, maxDecimals: 2 }) ?? 0,
      }),
    [initialBalance, baseSaving, incomeDelta, expenseDelta, monthsHorizon, annualYield],
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Dê um nome ao cenário para salvá-lo.");
      await createFinancialScenario({
        name: name.trim(),
        monthly_income_delta:
          parseDecimalInput(incomeDelta, { allowZero: true, maxDecimals: 2 }) ?? 0,
        monthly_expense_delta:
          parseDecimalInput(expenseDelta, { allowZero: true, maxDecimals: 2 }) ?? 0,
        monthly_saving_amount:
          parseDecimalInput(baseSaving, { allowZero: true, maxDecimals: 2 }) ?? 0,
        months_horizon: Math.max(1, Math.min(600, Number.parseInt(monthsHorizon, 10) || 12)),
        annual_yield_rate:
          parseDecimalInput(annualYield, { allowZero: true, maxDecimals: 2 }) ?? 0,
        notes: null,
      });
    },
    onSuccess: () => {
      setName("");
      setSaveError(null);
      setSaveSuccess("Cenário salvo na sua conta.");
      queryClient.invalidateQueries({ queryKey: ["financial_scenarios"] });
    },
    onError: (err: Error) => {
      setSaveSuccess(null);
      setSaveError(friendlyErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFinancialScenario(id),
    onSuccess: () => {
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ["financial_scenarios"] });
    },
    onError: (err: Error) => {
      setDeleteTarget(null);
      setSaveError(friendlyErrorMessage(err));
    },
  });

  function loadScenario(s: FinancialScenario) {
    setBaseSaving(String(s.monthly_saving_amount).replace(".", ","));
    setIncomeDelta(String(s.monthly_income_delta).replace(".", ","));
    setExpenseDelta(String(s.monthly_expense_delta).replace(".", ","));
    setMonthsHorizon(String(s.months_horizon));
    setAnnualYield(String(s.annual_yield_rate).replace(".", ","));
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);
    saveMutation.mutate();
  }

  const saved = scenariosQuery.data ?? [];

  return (
    <div className="space-y-5">
      <div className="three-stats">
        <div className="stat-card">
          <div className="stat-top">
            <span>Conservador (−20%)</span>
            <span className="stat-icon">
              <LineChartIcon size={18} />
            </span>
          </div>
          <div className="stat-value">{formatBrl(sim.finalConservative)}</div>
          <div className="stat-bottom">
            <span className="trend-text">Em {monthsHorizon || 12} meses</span>
          </div>
        </div>
        <div className="stat-card featured">
          <div className="stat-top">
            <span>Cenário atual</span>
            <span className="stat-icon">
              <LineChartIcon size={18} />
            </span>
          </div>
          <div className="stat-value">{formatBrl(sim.finalCurrent)}</div>
          <div className="stat-bottom">
            <span className="trend-text">
              Rend.: {formatBrl(sim.totalYieldCurrent)} · Aportes:{" "}
              {formatBrl(sim.totalContributedCurrent)}
            </span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Otimista (+20%)</span>
            <span className="stat-icon">
              <LineChartIcon size={18} />
            </span>
          </div>
          <div className="stat-value">{formatBrl(sim.finalOptimistic)}</div>
          <div className="stat-bottom">
            <span className="trend-text">+2 p.p. a.a. de rendimento</span>
          </div>
        </div>
      </div>

      <section className="panel">
        <SectionTitle
          title="Simulador de cenários"
          subtitle="As simulações rodam localmente e nada é salvo no banco até você clicar em Salvar."
        >
          {realTotalReais > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setInitialBalance(String(realTotalReais).replace(".", ","))}
            >
              Usar saldo real ({formatBrl(realTotalReais)})
            </Button>
          )}
        </SectionTitle>

        <div className="two-columns mt-4">
          <div className="form-stack">
            <div className="form-row">
              <div className="form-field">
                <Label htmlFor="sim-init">Saldo inicial (R$)</Label>
                <Input
                  id="sim-init"
                  inputMode="decimal"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  placeholder="0,00"
                />
              </div>
              <div className="form-field">
                <Label htmlFor="sim-base">Aporte mensal base (R$)</Label>
                <Input
                  id="sim-base"
                  inputMode="decimal"
                  value={baseSaving}
                  onChange={(e) => setBaseSaving(e.target.value)}
                />
              </div>
            </div>
            <div className="form-row">
              <div className="form-field">
                <Label htmlFor="sim-inc">Extra de receita/mês (R$)</Label>
                <Input
                  id="sim-inc"
                  inputMode="decimal"
                  value={incomeDelta}
                  onChange={(e) => setIncomeDelta(e.target.value)}
                />
              </div>
              <div className="form-field">
                <Label htmlFor="sim-exp">Ajuste de despesa/mês (R$)</Label>
                <Input
                  id="sim-exp"
                  inputMode="decimal"
                  value={expenseDelta}
                  onChange={(e) => setExpenseDelta(e.target.value)}
                />
              </div>
            </div>
            <div className="form-row">
              <div className="form-field">
                <Label htmlFor="sim-months">Horizonte (meses)</Label>
                <Input
                  id="sim-months"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={600}
                  value={monthsHorizon}
                  onChange={(e) => setMonthsHorizon(e.target.value)}
                />
              </div>
              <div className="form-field">
                <Label htmlFor="sim-rate">Rendimento anual (% a.a.)</Label>
                <Input
                  id="sim-rate"
                  inputMode="decimal"
                  value={annualYield}
                  onChange={(e) => setAnnualYield(e.target.value)}
                />
              </div>
            </div>

            <form onSubmit={handleSave} className="flex flex-wrap gap-2 pt-2">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nome para salvar este cenário..."
                className="flex-1 min-w-[180px]"
                maxLength={80}
              />
              <Button type="submit" disabled={saveMutation.isPending}>
                <Save size={15} /> Salvar cenário
              </Button>
            </form>
            {saveError && (
              <p className="auth-error" role="alert">
                {saveError}
              </p>
            )}
            {saveSuccess && <p className="text-xs text-primary">{saveSuccess}</p>}
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sim.points}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="label" stroke="rgba(255,255,255,0.45)" fontSize={11} />
                <YAxis
                  stroke="rgba(255,255,255,0.45)"
                  fontSize={11}
                  tickFormatter={(v) => `R$${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#14181a",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 10,
                  }}
                  formatter={(value: unknown) => formatBrl(Number(value ?? 0))}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="optimistic"
                  name="Otimista"
                  stroke="#34d399"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="current"
                  name="Atual"
                  stroke="#10b981"
                  strokeWidth={3}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="conservative"
                  name="Conservador"
                  stroke="#94a3b8"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="panel">
        <SectionTitle title="Cenários salvos" subtitle="Clique em carregar para reutilizar" />
        {saved.length === 0 ? (
          <div className="contributions-empty mt-4">
            <LineChartIcon size={22} />
            <p>Nenhum cenário salvo ainda.</p>
          </div>
        ) : (
          <div className="contributions-list mt-3">
            {saved.map((s) => (
              <div className="contribution-row flex-wrap sm:flex-nowrap" key={s.id}>
                <div className="transaction-description min-w-0 flex-1">
                  <strong>{s.name}</strong>
                  <span>
                    Aporte: {formatBrl(s.monthly_saving_amount)} · {s.months_horizon} meses ·{" "}
                    {s.annual_yield_rate}% a.a.
                  </span>
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <Button size="sm" variant="outline" onClick={() => loadScenario(s)}>
                    Carregar
                  </Button>
                  <button
                    type="button"
                    className="icon-button subtle"
                    aria-label={`Excluir cenário ${s.name}`}
                    onClick={() => setDeleteTarget(s)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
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
            <AlertDialogTitle>Excluir cenário?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteTarget?.name}" será removido permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              {deleteMutation.isPending ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
