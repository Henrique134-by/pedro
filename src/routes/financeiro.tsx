import { createFileRoute } from "@tanstack/react-router";
import { PersonalFinancePage } from "@/components/phase4/personal-finance-page";
import { pageHead } from "@/lib/format";
export const Route = createFileRoute("/financeiro")({
  head: () =>
    pageHead(
      "Financeiro",
      "Receitas, despesas, transferências, dívidas e planejamento mensal.",
    ),
  component: PersonalFinancePage,
});
