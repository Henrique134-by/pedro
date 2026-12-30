import { createFileRoute } from "@tanstack/react-router";
import { FinancialPlanningPage } from "@/components/phase6/financial-planning-page";
import { pageHead } from "@/lib/format";
export const Route = createFileRoute("/metas")({
  head: () =>
    pageHead(
      "Metas e planejamento",
      "Metas e reservas personalizáveis, orçamento mensal/anual, dívidas e cenários.",
    ),
  component: FinancialPlanningPage,
});
