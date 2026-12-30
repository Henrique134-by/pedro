import { useState } from "react";
import {
  Smartphone,
  Monitor,
  Download,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Share,
  MoreVertical,
  PlusSquare,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePWAInstall } from "@/hooks/use-pwa-install";
import { toast } from "sonner";

/**
 * Cartão discreto para instalação do Meu Capital na tela inicial do celular
 * ou como aplicativo de janela dedicada no computador (Chrome / Edge).
 */
export function PwaInstallCard() {
  const { canPrompt, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const isDesktop = !isIOS && !isAndroid;
  const [showGuide, setShowGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  async function handleInstall() {
    setInstalling(true);
    try {
      const result = await install();
      if (result === "accepted") {
        toast.success(
          isDesktop
            ? "Meu Capital instalado no computador!"
            : "Meu Capital instalado na tela inicial!",
        );
      } else if (result === "unavailable") {
        setShowGuide(true);
      }
    } finally {
      setInstalling(false);
    }
  }

  const DeviceIcon = isDesktop ? Monitor : Smartphone;
  const titleText = isDesktop ? "Instalar no computador" : "Instalar no celular";

  return (
    <section className="panel feature-panel" aria-label="Instalar aplicativo">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="feature-icon shrink-0">
            <DeviceIcon size={22} />
          </span>
          <div>
            <h2 className="text-base font-semibold">{titleText}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {isInstalled
                ? "O Meu Capital já está aberto como aplicativo dedicado."
                : isDesktop
                  ? "Instale o Meu Capital no Windows, Mac ou Linux pelo Chrome ou Edge para abrir em janela própria, com ícone na área de trabalho."
                  : "Adicione o ícone do Meu Capital na tela inicial do Android para abrir em tela cheia."}
            </p>
          </div>
        </div>
        {isInstalled && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary">
            <CheckCircle2 size={14} /> Instalado
          </span>
        )}
      </div>

      {!isInstalled && (
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {canPrompt ? (
            <Button
              type="button"
              onClick={() => void handleInstall()}
              disabled={installing}
              className="min-h-11 gap-2"
            >
              <Download size={16} />
              {installing ? "Abrindo instalador..." : titleText}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowGuide((prev) => !prev)}
              className="min-h-11 gap-2"
            >
              <DeviceIcon size={16} />
              {titleText}
              {showGuide ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </Button>
          )}
          {canPrompt && (
            <button
              type="button"
              onClick={() => setShowGuide((prev) => !prev)}
              className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {showGuide ? "Ocultar passo a passo" : "Ver como instalar manualmente"}
            </button>
          )}
        </div>
      )}

      {!isInstalled && showGuide && (
        <div className="mt-4 rounded-xl border border-border/80 bg-background/60 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            {isIOS
              ? "Como instalar no iPhone / iPad (Safari)"
              : isDesktop
                ? "Como instalar no computador (Chrome ou Edge)"
                : "Como instalar no Android (Chrome)"}
          </p>
          {isIOS ? (
            <ol className="mt-2.5 space-y-2 text-sm text-muted-foreground">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  1
                </span>
                <span>
                  Toque no botão <strong className="text-foreground">Compartilhar</strong>{" "}
                  <Share size={13} className="inline align-text-bottom text-primary" /> na barra do Safari.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  2
                </span>
                <span>
                  Role e selecione <strong className="text-foreground">Adicionar à Tela de Início</strong>{" "}
                  <PlusSquare size={13} className="inline align-text-bottom text-primary" />.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  3
                </span>
                <span>
                  Confirme em <strong className="text-foreground">Adicionar</strong> para criar o atalho.
                </span>
              </li>
            </ol>
          ) : isDesktop ? (
            <ol className="mt-2.5 space-y-2 text-sm text-muted-foreground">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  1
                </span>
                <span>
                  Abra o link publicado do <strong className="text-foreground">Meu Capital</strong>{" "}
                  no <strong className="text-foreground">Google Chrome</strong> ou{" "}
                  <strong className="text-foreground">Microsoft Edge</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  2
                </span>
                <span>
                  No canto direito da barra de endereços, clique no ícone de{" "}
                  <strong className="text-foreground">Instalar Meu Capital</strong> (ou menu{" "}
                  <MoreVertical size={13} className="inline align-text-bottom text-primary" /> →{" "}
                  <strong className="text-foreground">Transmitir, salvar e compartilhar → Instalar página como app</strong>).
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  3
                </span>
                <span>
                  Clique em <strong className="text-foreground">Instalar</strong>. O app abrirá em
                  janela própria e criará atalho na área de trabalho e no menu Iniciar.
                </span>
              </li>
            </ol>
          ) : (
            <ol className="mt-2.5 space-y-2 text-sm text-muted-foreground">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  1
                </span>
                <span>
                  Abra o menu do Chrome tocando nos três pontos{" "}
                  <MoreVertical size={13} className="inline align-text-bottom text-primary" /> no canto superior direito.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  2
                </span>
                <span>
                  Toque em <strong className="text-foreground">Instalar app</strong> ou{" "}
                  <strong className="text-foreground">Adicionar à tela inicial</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  3
                </span>
                <span>
                  Confirme em <strong className="text-foreground">Instalar</strong> e abra pelo novo ícone grafite e esmeralda.
                </span>
              </li>
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
