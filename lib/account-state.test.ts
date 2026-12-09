import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeAppState } from "./account-state";

test("first sign-in keeps this browser's state", () => {
  const local = { wallet: { plan: "parent" }, profile: { name: "Margot McGeagh" } };
  assert.deepEqual(mergeAppState(local, {}), local);
  assert.deepEqual(mergeAppState(local, null), local);
});

test("the account wins key by key and fills gaps from this browser", () => {
  const local = { wallet: { plan: "free" }, profile: { name: "Someone Else" }, search: { level: "auto", fast: false } };
  const server = { wallet: { plan: "coach" }, search: { level: "gale", fast: true } };
  const m = mergeAppState(local, server);
  assert.deepEqual(m.wallet, { plan: "coach" });
  assert.deepEqual(m.search, { level: "gale", fast: true });
  assert.deepEqual(m.profile, { name: "Someone Else" }, "falls back to this browser when the account has none");
});

test("retired keys from old saves are dropped", () => {
  const m = mergeAppState({ wallet: { plan: "free" } }, { wallet: { plan: "parent" }, recruit: { board: {} } } as never);
  assert.deepEqual(Object.keys(m), ["wallet"]);
});
