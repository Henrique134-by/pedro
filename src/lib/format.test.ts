import test from "node:test";
import assert from "node:assert/strict";
import { parseMoneyInput, formatMoney } from "./format";

test("parseMoneyInput parses Brazilian and dot-decimal formats accurately", () => {
  assert.equal(parseMoneyInput("1.250,50"), 125050);
  assert.equal(parseMoneyInput("R$ 50,5"), 5050);
  assert.equal(parseMoneyInput("1000.50"), 100050);
  assert.equal(parseMoneyInput("1.000"), 100000);
  assert.equal(parseMoneyInput("250"), 25000);
  assert.equal(parseMoneyInput("1,250.75"), 125075);
});

test("parseMoneyInput enforces positive values unless allowZero is true", () => {
  assert.equal(parseMoneyInput(""), null);
  assert.equal(parseMoneyInput("0"), null);
  assert.equal(parseMoneyInput("0,00"), null);
  assert.equal(parseMoneyInput("0,00", { allowZero: true }), 0);
  assert.equal(parseMoneyInput("-10,00"), null);
  assert.equal(parseMoneyInput("-10,00", { allowZero: true }), null);
  assert.equal(parseMoneyInput("abc"), null);
  assert.equal(parseMoneyInput("10,123"), null);
});

test("formatMoney formats centavos in BRL", () => {
  const formatted = formatMoney(1248000);
  assert.match(formatted, /12\.480,00/);
});
