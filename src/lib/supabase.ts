import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const PLACEHOLDER_HOSTS = new Set(["seu-projeto.supabase.co", "your-project.supabase.co"]);
const PLACEHOLDER_KEYS = new Set(["sua-chave-anonima-publica", "your-anon-key"]);

export function validateSupabaseConfig(
  rawUrl: string | undefined,
  rawAnonKey: string | undefined,
): { url: string; anonKey: string } | null {
  const url = rawUrl?.trim() ?? "";
  const anonKey = rawAnonKey?.trim() ?? "";
  if (!url || !anonKey) return null;
  if (PLACEHOLDER_KEYS.has(anonKey.toLowerCase())) return null;
  if (anonKey.startsWith("sb_secret_") || anonKey.startsWith("sbp_")) return null;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (PLACEHOLDER_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return { url, anonKey };
  } catch {
    return null;
  }
}

const config = validateSupabaseConfig(
  import.meta.env?.VITE_SUPABASE_URL as string | undefined,
  import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined,
);

let client: SupabaseClient | undefined;
if (config) {
  try {
    client = createClient(config.url, config.anonKey);
  } catch {
    client = undefined;
  }
}

export const isSupabaseConfigured = Boolean(client);

export const supabase: SupabaseClient = client as SupabaseClient;
