import { createFileRoute } from "@tanstack/react-router";
import { ReportsIntelligencePage } from "@/components/phase7/reports-intelligence-page";
import { pageHead } from "@/lib/format";

export const Route = createFileRoute("/relatorios")({
  head: () =>
    pageHead(
      "Relatórios e inteligência",
      "Gráficos detalhados, indicadores reais, evolução patrimonial, rentabilidade e exportação.",
    ),
  component: ReportsIntelligencePage,
});
