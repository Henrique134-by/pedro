import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Globe,
  CalendarDays,
  Wallet,
  LockKeyhole,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { PageHeading, SectionTitle } from "@/components/shared/page-elements";
import { PwaInstallCard } from "@/components/phase8/pwa-install-card";
import { BackupDataPanel } from "@/components/phase8/backup-data-panel";
import { useAuth } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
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

/**
 * Tela de Configurações completa (Fase 8):
 * - Preferências visuais e regionais
 * - Conta ativa com confirmação de logout
 * - Instalação PWA no celular
 * - Backup e restauração completa em JSON
 */
export function SettingsFullPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleConfirmSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      navigate({ to: "/" });
    } finally {
      setSigningOut(false);
      setConfirmLogout(false);
    }
  }

  return (
    <>
      <PageHeading
        title="Configurações"
        description="Um espaço pensado para você, com segurança, portabilidade e acesso rápido no celular."
      />

      <div className="two-columns">
        <section className="panel feature-panel">
          <SectionTitle title="Preferências do aplicativo" subtitle="Padrões da identidade visual" />
          <div className="settings-row">
            <Globe size={20} />
            <div>
              <strong>Idioma e moeda</strong>
              <span>Português brasileiro · Real (BRL)</span>
            </div>
          </div>
          <div className="settings-row">
            <CalendarDays size={20} />
            <div>
              <strong>Data e fuso horário</strong>
              <span>DD/MM/AAAA · America/Sao_Paulo</span>
            </div>
          </div>
          <div className="settings-row">
            <Wallet size={20} />
            <div>
              <strong>Aparência</strong>
              <span>Grafite e verde esmeralda</span>
            </div>
          </div>
          <div className="settings-row">
            <ShieldCheck size={20} />
            <div>
              <strong>Privacidade</strong>
              <span>
                {isSupabaseConfigured
                  ? "Acesso protegido por autenticação e RLS individual"
                  : "Banco de dados não conectado"}
              </span>
            </div>
          </div>
        </section>

        <section className="panel feature-panel">
          <span className="feature-icon">
            <LockKeyhole size={26} />
          </span>
          <h2>Sua conta</h2>
          <p>{user?.email ?? "Sem conta conectada"}</p>
          <div className="panel-footnote">
            {isSupabaseConfigured
              ? "Seus dados são privados, vinculados ao seu usuário e protegidos por Supabase Auth + RLS."
              : "Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para ativar sua conta privada."}
          </div>
          {isSupabaseConfigured && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmLogout(true)}
              className="sign-out-button min-h-11"
            >
              <LogOut size={16} /> Sair da conta
            </Button>
          )}
        </section>
      </div>

      <div className="mt-5 grid gap-5">
        <PwaInstallCard />
        <BackupDataPanel />
      </div>

      <AlertDialog open={confirmLogout} onOpenChange={setConfirmLogout}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sair da sua conta?</AlertDialogTitle>
            <AlertDialogDescription>
              Você precisará informar seu e-mail e senha novamente para acessar seus dados. Nenhum
              registro será apagado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" disabled={signingOut}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={signingOut}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmSignOut();
              }}
            >
              {signingOut ? "Saindo..." : "Confirmar saída"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
