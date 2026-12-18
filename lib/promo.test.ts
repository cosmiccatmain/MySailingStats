import assert from "node:assert/strict";
import { test } from "node:test";
import { discounted, matchPromo, promoCodes, promoTable } from "./promo";

test("promo codes: free and percent off", () => {
  const env = "adminunlock, CYCTEAM:60, bad:0, also-bad:150, spring:25";
  assert.deepEqual(promoCodes(env), ["adminunlock", "cycteam", "spring"]);
  assert.deepEqual(promoTable(env)[0], { code: "adminunlock", percent: 100 });
  assert.deepEqual(matchPromo("  ADMINUNLOCK ", env), { code: "adminunlock", percent: 100 });
  assert.deepEqual(matchPromo("cycteam", env), { code: "cycteam", percent: 60 });
  assert.equal(matchPromo("bad", env), null, "0% isn't a promo");
  assert.equal(matchPromo("adminunlock2", env), null);
  assert.equal(matchPromo(42, env), null);
  assert.equal(matchPromo("adminunlock", ""), null, "no codes set: nothing is discounted");
});

test("discounted prices", () => {
  assert.equal(discounted(7.99, 60), 3.2);
  assert.equal(discounted(149, 60), 59.6);
  assert.equal(discounted(14.99, 100), 0);
});
