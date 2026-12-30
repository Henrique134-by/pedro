import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage } from "@/components/shared/section-pages";
import { ReportsIntelligencePage } from "@/components/phase7/reports-intelligence-page";
import { isSupabaseConfigured } from "@/lib/supabase";
import { pageHead } from "@/lib/format";
export const Route = createFileRoute("/relatorios")({
  head: () =>
    pageHead(
      "Relatórios e inteligência",
      "Gráficos detalhados, indicadores reais, evolução patrimonial, rentabilidade e exportação.",
    ),
  component: RelatoriosRoute,
});
function RelatoriosRoute() {
  if (isSupabaseConfigured) return <ReportsIntelligencePage />;
  return <ReportsPage />;
}
