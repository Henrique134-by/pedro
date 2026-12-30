import test from "node:test";
import assert from "node:assert/strict";
import { validateSupabaseConfig } from "./supabase";

test("returns null for missing or blank values", () => {
  assert.equal(validateSupabaseConfig(undefined, undefined), null);
  assert.equal(validateSupabaseConfig("", "key"), null);
  assert.equal(validateSupabaseConfig("https://abc.supabase.co", "   "), null);
});

test("returns null for non-http(s) or malformed URLs", () => {
  assert.equal(validateSupabaseConfig("MY_VITE_SUPABASE_URL", "anon-key"), null);
  assert.equal(validateSupabaseConfig("seu-projeto.supabase.co", "anon-key"), null);
  assert.equal(validateSupabaseConfig("ftp://abc.supabase.co", "anon-key"), null);
});

test("returns null for placeholder values from .env.example", () => {
  assert.equal(
    validateSupabaseConfig("https://seu-projeto.supabase.co", "real-key"),
    null,
  );
  assert.equal(
    validateSupabaseConfig("https://real-project.supabase.co", "sua-chave-anonima-publica"),
    null,
  );
});

test("rejects secret keys and personal access tokens in browser config", () => {
  assert.equal(
    validateSupabaseConfig("https://real-project.supabase.co", "sb_secret_example"),
    null,
  );
  assert.equal(
    validateSupabaseConfig("https://real-project.supabase.co", "sbp_example"),
    null,
  );
});

test("accepts and trims valid http(s) Supabase configuration", () => {
  assert.deepEqual(
    validateSupabaseConfig("  https://myproject.supabase.co  ", "  sb_publishable_valid  "),
    { url: "https://myproject.supabase.co", anonKey: "sb_publishable_valid" },
  );
});
