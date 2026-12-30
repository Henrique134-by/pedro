import { createFileRoute } from "@tanstack/react-router";
import { ConsolidatedOverview } from "@/components/phase4/consolidated-overview";
import { pageHead } from "@/lib/format";

export const Route = createFileRoute("/")({
  head: () =>
    pageHead("Dashboard", "Uma visão clara das suas finanças pessoais e atividades profissionais."),
  component: Dashboard,
});

function Dashboard() {
  return (
    <ConsolidatedOverview
      title="Dashboard"
      description="Sua vida financeira real, separando pessoal, profissional e consolidado."
    />
  );
}
