import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bike, BriefcaseBusiness } from "lucide-react";
import { WorkDeliveriesPage } from "@/components/ops/work-deliveries-page";
import { EmploymentFormalPage } from "@/components/phase5/employment-formal-page";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/format";

export const Route = createFileRoute("/trabalho")({
  head: () =>
    pageHead(
      "Trabalho",
      "Acompanhe suas entregas (iFood/99) e seu emprego formal com escalas configuráveis.",
    ),
  component: TrabalhoRoute,
});

function TrabalhoRoute() {
  const [tab, setTab] = useState<"deliveries" | "employment">("employment");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <Button
          size="sm"
          variant={tab === "employment" ? "default" : "outline"}
          onClick={() => setTab("employment")}
        >
          <BriefcaseBusiness size={15} /> Emprego formal
        </Button>
        <Button
          size="sm"
          variant={tab === "deliveries" ? "default" : "outline"}
          onClick={() => setTab("deliveries")}
        >
          <Bike size={15} /> Entregas (iFood e 99)
        </Button>
      </div>

      {tab === "employment" ? <EmploymentFormalPage /> : <WorkDeliveriesPage />}
    </div>
  );
}
