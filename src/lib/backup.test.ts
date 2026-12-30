import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_FORMAT_ID,
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  summarizeBackupPayload,
  validateBackupPayload,
} from "./backup";

describe("backup validation & summary (Phase 8)", () => {
  it("aceita um payload válido e calcula o resumo corretamente", () => {
    const res = validateBackupPayload({
      format: BACKUP_FORMAT_ID,
      version: BACKUP_SCHEMA_VERSION,
      exportedAt: "2026-12-30T10:00:00.000Z",
      userEmail: "usuario@exemplo.com",
      tables: {
        accounts: [{ id: "a1", name: "Conta principal", current_balance: 150000 }],
        financial_goals: [
          { id: "g1", name: "Reserva", target_amount: 5000 },
          { id: "g2", name: "Viagem", target_amount: 3000 },
        ],
      },
    });
    assert.equal(res.ok, true);
    if (!res.ok) return;

    const summary = summarizeBackupPayload(res.payload);
    assert.equal(summary.totalRecords, 3);
    assert.equal(summary.rows.length, 2);
    assert.equal(summary.userEmail, "usuario@exemplo.com");
  });

  it("rejeita arquivos com formato incompatível ou versão desconhecida", () => {
    const badFormat = validateBackupPayload({ format: "outro-app", version: 1, tables: {} });
    assert.equal(badFormat.ok, false);

    const badVersion = validateBackupPayload({
      format: BACKUP_FORMAT_ID,
      version: 99,
      exportedAt: "2026-12-30T10:00:00.000Z",
      tables: {},
    });
    assert.equal(badVersion.ok, false);
  });

  it("rejeita tabelas desconhecidas e remove chaves perigosas de protótipo", () => {
    const unknownTable = validateBackupPayload({
      format: BACKUP_FORMAT_ID,
      version: BACKUP_SCHEMA_VERSION,
      exportedAt: "2026-12-30T10:00:00.000Z",
      tables: { tabela_maliciosa: [{ id: "x" }] },
    });
    assert.equal(unknownTable.ok, false);

    const polluted = JSON.parse(
      `{"format":"${BACKUP_FORMAT_ID}","version":1,"exportedAt":"2026-12-30T10:00:00.000Z","tables":{"accounts":[{"id":"a1","__proto__":{"admin":true}}]}}`,
    );
    const cleaned = validateBackupPayload(polluted);
    assert.equal(cleaned.ok, true);
    if (!cleaned.ok) return;
    assert.equal(Object.prototype.hasOwnProperty.call(cleaned.payload.tables.accounts[0], "__proto__"), false);
  });

  it("gera nome de arquivo datado no padrão meu-capital-backup-AAAA-MM-DD-HHmm.json", () => {
    const name = buildBackupFilename(new Date(2026, 11, 30, 9, 5));
    assert.equal(name, "meu-capital-backup-2026-12-30-0905.json");
  });
});
