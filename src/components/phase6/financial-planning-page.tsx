import { useState } from "react";
import { CalendarRange, LineChart, Receipt, Target } from "lucide-react";
import { PageHeading } from "@/components/shared/page-elements";
import { PlanningGoalsPanel } from "@/components/phase6/planning-goals-panel";
import { BudgetPlanPanel } from "@/components/phase6/budget-plan-panel";
import { ScenarioSimulatorPanel } from "@/components/phase6/scenario-simulator-panel";
import { DebtsPanel } from "@/components/phase4/debts-panel";
import { Button } from "@/components/ui/button";

type PlanningTab = "goals" | "budget" | "debts" | "simulator";

export function FinancialPlanningPage() {
  const [tab, setTab] = useState<PlanningTab>("goals");

  return (
    <div className="space-y-5">
      <PageHeading
        title="Planejamento financeiro"
        description="Metas e reservas personalizáveis, orçamento mensal/anual, dívidas e simulação de cenários."
      />

      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {(
          [
            ["goals", "Metas e reservas", Target],
            ["budget", "Mensal e anual", CalendarRange],
            ["debts", "Dívidas", Receipt],
            ["simulator", "Simulador de cenários", LineChart],
          ] as const
        ).map(([key, label, Icon]) => (
          <Button
            key={key}
            size="sm"
            variant={tab === key ? "default" : "outline"}
            onClick={() => setTab(key)}
          >
            <Icon size={15} /> {label}
          </Button>
        ))}
      </div>

      {tab === "goals" && <PlanningGoalsPanel />}
      {tab === "budget" && <BudgetPlanPanel />}
      {tab === "debts" && <DebtsPanel />}
      {tab === "simulator" && <ScenarioSimulatorPanel />}
    </div>
  );
}
