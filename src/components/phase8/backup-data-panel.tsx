import { useRef, useState, type ChangeEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  DatabaseBackup,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileJson,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  buildBackupFilename,
  exportFullBackup,
  importFullBackup,
  summarizeBackupPayload,
  validateBackupPayload,
  type BackupImportReport,
  type BackupPayload,
  type BackupSummary,
  type ImportConflictStrategy,
} from "@/lib/backup";

function formatBackupDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

/**
 * Painel de Backup e Restauração de Dados em Configurações (Fase 8).
 * Permite exportar um JSON completo do usuário autenticado e restaurar
 * com validação prévia, resumo detalhado e proteção contra duplicação silenciosa.
 */
export function BackupDataPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportWarnings, setExportWarnings] = useState<string[]>([]);

  const [pendingPayload, setPendingPayload] = useState<BackupPayload | null>(null);
  const [pendingSummary, setPendingSummary] = useState<BackupSummary | null>(null);
  const [pendingFilename, setPendingFilename] = useState<string>("");
  const [strategy, setStrategy] = useState<ImportConflictStrategy>("skip");
  const [importing, setImporting] = useState(false);
  const [lastReport, setLastReport] = useState<BackupImportReport | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const canUseBackup = isSupabaseConfigured && Boolean(user);

  async function handleExport() {
    if (!user) return;
    setExporting(true);
    setExportWarnings([]);
    try {
      const { payload, warnings } = await exportFullBackup(user.id, user.email ?? null);
      const summary = summarizeBackupPayload(payload);
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = buildBackupFilename();
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setExportWarnings(warnings);
      toast.success(
        `Backup exportado com ${summary.totalRecords} registro(s). Guarde o arquivo em local seguro.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro ao gerar o backup.";
      toast.error(message);
    } finally {
      setExporting(false);
    }
  }

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setValidationError(null);
    setLastReport(null);

    if (file.size > 25 * 1024 * 1024) {
      setValidationError("O arquivo selecionado é muito grande (limite de 25 MB).");
      return;
    }

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const validation = validateBackupPayload(parsed);
      if (!validation.ok) {
        setValidationError(validation.error);
        toast.error(validation.error);
        return;
      }

      const summary = summarizeBackupPayload(validation.payload);
      if (summary.totalRecords === 0) {
        setValidationError("O backup é válido, mas não contém registros para restaurar.");
        return;
      }

      setPendingPayload(validation.payload);
      setPendingSummary(summary);
      setPendingFilename(file.name);
      setStrategy("skip");
    } catch {
      const message = "Não foi possível ler o arquivo. Confirme se ele é um JSON válido.";
      setValidationError(message);
      toast.error(message);
    }
  }

  async function handleConfirmImport() {
    if (!pendingPayload || !user) return;
    setImporting(true);
    try {
      const report = await importFullBackup(pendingPayload, user.id, strategy);
      setLastReport(report);
      setPendingPayload(null);
      setPendingSummary(null);
      await queryClient.invalidateQueries();

      const failedTables = report.tables.filter((t) => t.error !== null);
      if (failedTables.length > 0) {
        toast.warning(
          `Importação concluída com avisos: ${report.totalImported} gravado(s), ${failedTables.length} tabela(s) com alerta.`,
        );
      } else {
        toast.success(
          `Backup restaurado: ${report.totalImported} registro(s) processado(s) e ${report.totalSkipped} ignorado(s).`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao restaurar o backup.";
      toast.error(message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <section className="panel feature-panel" aria-label="Backup e portabilidade dos dados">
      <div className="flex items-start gap-3">
        <span className="feature-icon shrink-0">
          <DatabaseBackup size={22} />
        </span>
        <div>
          <h2 className="text-base font-semibold">Backup e Dados</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Exporte uma cópia completa em JSON com todos os seus registros (contas, financeiro,
            trabalho, veículos, metas, dívidas e cenários) ou restaure um backup anterior com
            validação prévia.
          </p>
        </div>
      </div>

      {!canUseBackup ? (
        <div className="panel-footnote mt-4">
          Conecte o Supabase e faça login para exportar ou restaurar seus dados reais.
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Button
              type="button"
              onClick={() => void handleExport()}
              disabled={exporting}
              className="min-h-11 gap-2"
            >
              {exporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              {exporting ? "Preparando backup..." : "Exportar Backup Completo (JSON)"}
            </Button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => void handleFileSelected(e)}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className="min-h-11 gap-2"
            >
              <Upload size={16} />
              Importar / Restaurar Backup
            </Button>
          </div>

          {validationError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >
              <AlertTriangle size={17} className="mt-0.5 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {exportWarnings.length > 0 && (
            <div className="mt-4 rounded-xl border border-border bg-background/60 p-3 text-xs text-muted-foreground">
              <strong className="block text-foreground">Aviso na exportação:</strong>
              <span className="mt-1 block">
                Algumas tabelas opcionais ainda não existem no seu Supabase e foram exportadas como
                vazias: {exportWarnings.join(", ")}.
              </span>
            </div>
          )}

          {lastReport && (
            <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
              <div className="flex items-center gap-2 font-medium text-primary">
                <CheckCircle2 size={16} />
                <span>Resumo da última restauração</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {lastReport.totalImported} registro(s) importado(s)/atualizado(s) ·{" "}
                {lastReport.totalSkipped} ignorado(s) ou com alerta.
              </p>
              <ul className="mt-2.5 max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                {lastReport.tables.map((table) => (
                  <li key={table.key} className="flex items-center justify-between gap-2">
                    <span className="truncate">{table.label}</span>
                    {table.error ? (
                      <span className="shrink-0 text-destructive" title={table.error}>
                        Alerta
                      </span>
                    ) : (
                      <span className="shrink-0 text-foreground">
                        {table.imported} / {table.attempted}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="panel-footnote mt-4">
            Recomendação: faça um backup mensal e armazene no Google Drive ou em local privado.
            Restaurar nunca apaga registros que já existem fora do arquivo.
          </div>
        </>
      )}

      <Dialog
        open={Boolean(pendingPayload && pendingSummary)}
        onOpenChange={(open) => {
          if (!open && !importing) {
            setPendingPayload(null);
            setPendingSummary(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileJson size={18} className="text-primary" />
              Confirmar restauração de backup
            </DialogTitle>
            <DialogDescription>
              Revise o conteúdo do arquivo antes de aplicar no banco de dados. Nenhum registro será
              duplicado silenciosamente.
            </DialogDescription>
          </DialogHeader>

          {pendingSummary && (
            <div className="space-y-4 py-1 text-sm">
              <div className="rounded-xl border border-border bg-background/60 p-3 text-xs text-muted-foreground">
                <div className="flex justify-between gap-2">
                  <span>Arquivo</span>
                  <strong className="truncate text-foreground">{pendingFilename}</strong>
                </div>
                <div className="mt-1 flex justify-between gap-2">
                  <span>Gerado em</span>
                  <strong className="text-foreground">
                    {formatBackupDate(pendingSummary.exportedAt)}
                  </strong>
                </div>
                <div className="mt-1 flex justify-between gap-2">
                  <span>Total de registros</span>
                  <strong className="text-primary">{pendingSummary.totalRecords}</strong>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  O que será importado
                </p>
                <div className="max-h-44 overflow-y-auto rounded-xl border border-border divide-y divide-border/60">
                  {pendingSummary.rows.map((row) => (
                    <div
                      key={row.key}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <span>{row.label}</span>
                      <strong className="text-foreground">{row.count}</strong>
                    </div>
                  ))}
                </div>
              </div>

              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Se um registro já existir
                </legend>
                <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-border p-3 hover:border-primary/40">
                  <input
                    type="radio"
                    name="conflict-strategy"
                    checked={strategy === "skip"}
                    onChange={() => setStrategy("skip")}
                    className="mt-1 accent-primary"
                  />
                  <span className="text-xs">
                    <strong className="block text-foreground">
                      Ignorar existentes (recomendado)
                    </strong>
                    <span className="text-muted-foreground">
                      Adiciona apenas registros ausentes, preservando seus dados atuais.
                    </span>
                  </span>
                </label>
                <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-border p-3 hover:border-primary/40">
                  <input
                    type="radio"
                    name="conflict-strategy"
                    checked={strategy === "upsert"}
                    onChange={() => setStrategy("upsert")}
                    className="mt-1 accent-primary"
                  />
                  <span className="text-xs">
                    <strong className="block text-foreground">Atualizar registros existentes</strong>
                    <span className="text-muted-foreground">
                      Sobrescreve os registros que tenham o mesmo identificador do backup.
                    </span>
                  </span>
                </label>
              </fieldset>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={importing}
              onClick={() => {
                setPendingPayload(null);
                setPendingSummary(null);
              }}
              className="min-h-11"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={importing}
              onClick={() => void handleConfirmImport()}
              className="min-h-11 gap-2"
            >
              {importing ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              {importing ? "Restaurando..." : "Confirmar restauração"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
