import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeAppState } from "./account-state";

test("first sign-in keeps this browser's state", () => {
  const local = { wallet: { plan: "parent" }, profile: { name: "Margot McGeagh" } };
  assert.deepEqual(mergeAppState(local, {}), local);
  assert.deepEqual(mergeAppState(local, null), local);
});

test("the account wins for plan and sailor; boards are merged", () => {
  const local = {
    wallet: { plan: "free" },
    profile: { name: "Someone Else" },
    recruit: { program: { name: "Local Program" }, board: { a: { stage: "Watching" }, b: { stage: "Visit" } } },
  };
  const server = {
    wallet: { plan: "recruiter" },
    recruit: { program: { name: "Stanford University" }, board: { b: { stage: "Offer" }, c: { stage: "Contacted" } } },
  };
  const m = mergeAppState(local, server);
  assert.deepEqual(m.wallet, { plan: "recruiter" });
  assert.deepEqual(m.profile, { name: "Someone Else" }, "falls back to this browser when the account has none");
  const r = m.recruit as { program: { name: string }; board: Record<string, { stage: string }> };
  assert.equal(r.program.name, "Stanford University");
  assert.deepEqual(Object.keys(r.board).sort(), ["a", "b", "c"]);
  assert.equal(r.board.b.stage, "Offer");
});
