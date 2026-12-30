import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Fuel, Wrench } from "lucide-react";
import { VehiclesOpsPage } from "@/components/phase5/vehicles-ops-page";
import { VehiclesFuelPage } from "@/components/ops/vehicles-fuel-page";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/format";

export const Route = createFileRoute("/veiculos")({
  head: () =>
    pageHead(
      "Veículos",
      "Gerencie veículos próprios ou alugados, aluguéis, manutenções, custos operacionais e consumo real.",
    ),
  component: VeiculosRoute,
});

function VeiculosRoute() {
  const [tab, setTab] = useState<"ops" | "fuel">("ops");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <Button
          size="sm"
          variant={tab === "ops" ? "default" : "outline"}
          onClick={() => setTab("ops")}
        >
          <Wrench size={15} /> Veículos e custos
        </Button>
        <Button
          size="sm"
          variant={tab === "fuel" ? "default" : "outline"}
          onClick={() => setTab("fuel")}
        >
          <Fuel size={15} /> Combustível (km/L)
        </Button>
      </div>

      {tab === "ops" ? <VehiclesOpsPage /> : <VehiclesFuelPage />}
    </div>
  );
}
