/**
 * Motor de Backup e Restauração JSON (Fase 8).
 *
 * - Exporta todas as tabelas de dados do usuário autenticado em um único arquivo JSON datado.
 * - Valida estrutura, versão, nomes de tabela permitidos e protege contra protótipo inválido.
 * - Restaura em ordem de dependência (pais antes de filhos) com escolha explícita:
 *   "skip" (ignora registros já existentes) ou "upsert" (atualiza registros existentes pelo ID).
 * - Nunca apaga registros existentes nem mistura dados demonstrativos.
 */

import { supabase, isSupabaseConfigured } from "@/lib/supabase";

export const BACKUP_FORMAT_ID = "meu-capital-backup";
export const BACKUP_SCHEMA_VERSION = 1;

export type BackupTableMeta = {
  key: string;
  label: string;
  conflictColumn?: string;
  hasUserId?: boolean;
};

/**
 * Ordem estrita de dependência referencial (pais antes de filhos).
 */
export const BACKUP_TABLES: readonly BackupTableMeta[] = [
  { key: "profiles", label: "Perfil", conflictColumn: "id", hasUserId: false },
  { key: "accounts", label: "Contas", conflictColumn: "id", hasUserId: true },
  { key: "categories", label: "Categorias", conflictColumn: "id", hasUserId: true },
  { key: "transactions", label: "Transações", conflictColumn: "id", hasUserId: true },
  { key: "account_transfers", label: "Transferências entre contas", conflictColumn: "id", hasUserId: true },
  { key: "goals", label: "Metas (base)", conflictColumn: "id", hasUserId: true },
  { key: "goal_contributions", label: "Aportes de metas (base)", conflictColumn: "id", hasUserId: true },
  { key: "motorcycles", label: "Motocicletas", conflictColumn: "id", hasUserId: true },
  { key: "motorcycle_costs", label: "Custos de motocicleta", conflictColumn: "id", hasUserId: true },
  { key: "fuel_entries", label: "Abastecimentos", conflictColumn: "id", hasUserId: true },
  { key: "delivery_shifts", label: "Jornadas de entregas", conflictColumn: "id", hasUserId: true },
  {
    key: "delivery_platform_entries",
    label: "Lançamentos por plataforma",
    conflictColumn: "id",
    hasUserId: true,
  },
  {
    key: "employment_settings",
    label: "Configuração de emprego (base)",
    conflictColumn: "user_id",
    hasUserId: true,
  },
  { key: "employment_entries", label: "Lançamentos de emprego (base)", conflictColumn: "id", hasUserId: true },
  { key: "employment_configs", label: "Vínculos de emprego", conflictColumn: "id", hasUserId: true },
  { key: "payroll_entries", label: "Holerites e eventos", conflictColumn: "id", hasUserId: true },
  { key: "vehicles", label: "Veículos", conflictColumn: "id", hasUserId: true },
  { key: "vehicle_costs", label: "Custos de veículos", conflictColumn: "id", hasUserId: true },
  { key: "debts", label: "Dívidas", conflictColumn: "id", hasUserId: true },
  { key: "debt_payments", label: "Pagamentos de dívidas", conflictColumn: "id", hasUserId: true },
  {
    key: "monthly_plans",
    label: "Planos mensais (base)",
    conflictColumn: "user_id,reference_month",
    hasUserId: true,
  },
  { key: "financial_goals", label: "Metas e reservas", conflictColumn: "id", hasUserId: true },
  {
    key: "financial_goal_contributions",
    label: "Movimentações de metas e reservas",
    conflictColumn: "id",
    hasUserId: true,
  },
  {
    key: "budget_plans",
    label: "Planejamento orçamentário",
    conflictColumn: "user_id,period_type,reference_period",
    hasUserId: true,
  },
  { key: "financial_scenarios", label: "Cenários financeiros", conflictColumn: "id", hasUserId: true },
] as const;

const ALLOWED_TABLE_KEYS = new Set(BACKUP_TABLES.map((t) => t.key));
const FORBIDDEN_ROW_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export type BackupPayload = {
  format: typeof BACKUP_FORMAT_ID;
  version: number;
  exportedAt: string;
  userEmail: string | null;
  tables: Record<string, Array<Record<string, unknown>>>;
};

export type BackupValidationResult =
  | { ok: true; payload: BackupPayload }
  | { ok: false; error: string };

export type BackupSummaryRow = {
  key: string;
  label: string;
  count: number;
};

export type BackupSummary = {
  exportedAt: string;
  userEmail: string | null;
  totalRecords: number;
  rows: BackupSummaryRow[];
};

export type ImportConflictStrategy = "skip" | "upsert";

export type BackupImportTableResult = {
  key: string;
  label: string;
  attempted: number;
  imported: number;
  skipped: number;
  error: string | null;
};

export type BackupImportReport = {
  totalAttempted: number;
  totalImported: number;
  totalSkipped: number;
  tables: BackupImportTableResult[];
};

function sanitizeRow(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_ROW_KEYS.has(k)) continue;
    clean[k] = v;
  }
  return clean;
}

/**
 * Valida rigorosamente um objeto lido de um arquivo JSON de backup.
 * Recusa arquivos de outro formato, versões desconhecidas ou tabelas não permitidas.
 */
export function validateBackupPayload(input: unknown): BackupValidationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "O arquivo não contém um objeto JSON válido." };
  }

  const candidate = input as Record<string, unknown>;
  if (candidate["format"] !== BACKUP_FORMAT_ID) {
    return {
      ok: false,
      error: "Arquivo incompatível. Selecione um backup gerado pelo Meu Capital.",
    };
  }

  const version = candidate["version"];
  if (typeof version !== "number" || version !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Versão de backup não suportada (${String(version)}).`,
    };
  }

  const exportedAt = candidate["exportedAt"];
  if (typeof exportedAt !== "string" || Number.isNaN(Date.parse(exportedAt))) {
    return { ok: false, error: "Data de exportação ausente ou inválida no arquivo." };
  }

  const tablesRaw = candidate["tables"];
  if (!tablesRaw || typeof tablesRaw !== "object" || Array.isArray(tablesRaw)) {
    return { ok: false, error: "Seção de tabelas ausente ou inválida no arquivo." };
  }

  const tables: Record<string, Array<Record<string, unknown>>> = {};
  for (const [key, rowsRaw] of Object.entries(tablesRaw as Record<string, unknown>)) {
    if (FORBIDDEN_ROW_KEYS.has(key)) continue;
    if (!ALLOWED_TABLE_KEYS.has(key)) {
      return { ok: false, error: `Tabela desconhecida no backup: "${key}".` };
    }
    if (!Array.isArray(rowsRaw)) {
      return { ok: false, error: `Os dados da tabela "${key}" devem estar em formato de lista.` };
    }
    const cleanRows: Array<Record<string, unknown>> = [];
    for (const row of rowsRaw) {
      const sanitized = sanitizeRow(row);
      if (!sanitized) {
        return { ok: false, error: `Registro inválido encontrado na tabela "${key}".` };
      }
      cleanRows.push(sanitized);
    }
    tables[key] = cleanRows;
  }

  const userEmail =
    typeof candidate["userEmail"] === "string" ? candidate["userEmail"] : null;

  return {
    ok: true,
    payload: {
      format: BACKUP_FORMAT_ID,
      version: BACKUP_SCHEMA_VERSION,
      exportedAt,
      userEmail,
      tables,
    },
  };
}

export function summarizeBackupPayload(payload: BackupPayload): BackupSummary {
  const rows: BackupSummaryRow[] = [];
  let totalRecords = 0;

  for (const meta of BACKUP_TABLES) {
    const count = payload.tables[meta.key]?.length ?? 0;
    if (count > 0) {
      rows.push({ key: meta.key, label: meta.label, count });
      totalRecords += count;
    }
  }

  return {
    exportedAt: payload.exportedAt,
    userEmail: payload.userEmail,
    totalRecords,
    rows,
  };
}

export function buildBackupFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `meu-capital-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}-${pad(date.getHours())}${pad(date.getMinutes())}.json`;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

/**
 * Coleta todos os registros do usuário autenticado em cada tabela do Supabase.
 * Tabelas de fases cuja migration ainda não foi aplicada são ignoradas com segurança.
 */
export async function exportFullBackup(userId: string, userEmail: string | null): Promise<{
  payload: BackupPayload;
  warnings: string[];
}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error("Banco de dados não configurado.");
  }

  const tables: Record<string, Array<Record<string, unknown>>> = {};
  const warnings: string[] = [];

  for (const meta of BACKUP_TABLES) {
    const query = meta.hasUserId === false
      ? supabase.from(meta.key).select("*").eq("id", userId)
      : supabase.from(meta.key).select("*").eq("user_id", userId);

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        warnings.push(`${meta.label} (tabela ainda não criada no Supabase)`);
        tables[meta.key] = [];
        continue;
      }
      throw new Error(`Falha ao exportar "${meta.label}": ${error.message}`);
    }
    tables[meta.key] = (data ?? []) as Array<Record<string, unknown>>;
  }

  return {
    payload: {
      format: BACKUP_FORMAT_ID,
      version: BACKUP_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      userEmail,
      tables,
    },
    warnings,
  };
}

/**
 * Restaura os registros do backup no Supabase vinculando `user_id` ao usuário autenticado
 * (impede gravação em conta alheia e respeita integralmente as políticas RLS).
 */
export async function importFullBackup(
  payload: BackupPayload,
  userId: string,
  strategy: ImportConflictStrategy,
): Promise<BackupImportReport> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error("Banco de dados não configurado.");
  }

  const results: BackupImportTableResult[] = [];
  let totalAttempted = 0;
  let totalImported = 0;
  let totalSkipped = 0;

  for (const meta of BACKUP_TABLES) {
    const rawRows = payload.tables[meta.key] ?? [];
    if (rawRows.length === 0) continue;

    // Garante vínculo estrito com o usuário autenticado atual (proteção RLS).
    const useNonIdConflict = (meta.conflictColumn ?? "id") !== "id";
    const rows = rawRows.map((row) => {
      const scoped: Record<string, unknown> =
        meta.hasUserId === false ? { ...row, id: userId } : { ...row, user_id: userId };
      if (useNonIdConflict && strategy === "upsert") {
        const clone: Record<string, unknown> = { ...scoped };
        delete clone["id"];
        return clone;
      }
      return scoped;
    });

    totalAttempted += rows.length;

    const { error, count } = await supabase
      .from(meta.key)
      .upsert(rows, {
        onConflict: meta.conflictColumn ?? "id",
        ignoreDuplicates: strategy === "skip",
        count: "exact",
      });

    if (error) {
      if (isMissingTableError(error)) {
        results.push({
          key: meta.key,
          label: meta.label,
          attempted: rows.length,
          imported: 0,
          skipped: rows.length,
          error: "Tabela não encontrada no Supabase (execute a migration correspondente).",
        });
        totalSkipped += rows.length;
        continue;
      }
      results.push({
        key: meta.key,
        label: meta.label,
        attempted: rows.length,
        imported: 0,
        skipped: rows.length,
        error: error.message,
      });
      totalSkipped += rows.length;
      continue;
    }

    const imported = typeof count === "number" ? count : rows.length;
    const skipped = Math.max(0, rows.length - imported);
    totalImported += imported;
    totalSkipped += skipped;

    results.push({
      key: meta.key,
      label: meta.label,
      attempted: rows.length,
      imported,
      skipped,
      error: null,
    });
  }

  return {
    totalAttempted,
    totalImported,
    totalSkipped,
    tables: results,
  };
}
