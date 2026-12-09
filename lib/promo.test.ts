import assert from "node:assert/strict";
import { test } from "node:test";
import { matchPromo, promoCodes } from "./promo";

test("promo codes", () => {
  const env = "adminunlock, Summer26";
  assert.deepEqual(promoCodes(env), ["adminunlock", "summer26"]);
  assert.equal(matchPromo("adminunlock", env), "adminunlock");
  assert.equal(matchPromo("  ADMINUNLOCK ", env), "adminunlock", "case and spaces don't matter");
  assert.equal(matchPromo("SUMMER26", env), "summer26");
  assert.equal(matchPromo("adminunlock2", env), null);
  assert.equal(matchPromo("", env), null);
  assert.equal(matchPromo(42, env), null);
  assert.equal(matchPromo("adminunlock", ""), null, "no codes set: nothing is free");
});
