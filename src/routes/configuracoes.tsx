import { createFileRoute } from "@tanstack/react-router";
import { SettingsFullPage } from "@/components/phase8/settings-full-page";
import { pageHead } from "@/lib/format";

export const Route = createFileRoute("/configuracoes")({
  head: () =>
    pageHead(
      "Configurações",
      "Preferências, instalação no celular, backup de dados e segurança do Meu Capital.",
    ),
  component: SettingsFullPage,
});
