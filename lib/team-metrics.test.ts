import assert from "node:assert/strict";
import { test } from "node:test";
import { improvingQuickest, memberStats, pickReasons, rankBySpeed, topPicks, type MemberResult } from "./team-metrics";

const NOW = Date.parse("2026-12-01T00:00:00Z");
const r = (date: string, pct: number, tier: MemberResult["tier"] = "champ", place = 10): MemberResult => ({ date, pct, tier, place, entrants: 100, regatta: `R ${date}` });

test("speed weighs fleet level; improvement compares the last six months with before", () => {
  const champ = memberStats("Champ", 8, [r("2026-10-01", 60), r("2026-08-01", 70), r("2025-10-01", 40), r("2025-08-01", 50)], NOW);
  assert.equal(champ.speed, 55);
  assert.equal(champ.recent, 65);
  assert.equal(champ.prior, 45);
  assert.equal(champ.improvement, 20);
  const green = memberStats("Green", 4, [r("2026-10-01", 90, "green"), r("2026-09-01", 90, "green")], NOW);
  assert.ok(green.speed! < 60, "winning Green is not the same as beating 90% of a Championship fleet");
  assert.equal(green.improvement, null, "needs results on both sides of six months");
  const none = memberStats("New", 0, [], NOW);
  assert.equal(none.speed, null);
});

test("rankings, top picks and improvers", () => {
  const a = memberStats("A", 6, [r("2026-10-01", 80, "champ", 2), r("2026-09-01", 85, "champ", 1), r("2025-06-01", 60), r("2025-05-01", 55)], NOW);
  const b = memberStats("B", 6, [r("2026-10-01", 50), r("2026-09-01", 55), r("2025-06-01", 52), r("2025-05-01", 54)], NOW);
  const c = memberStats("C", 0, [], NOW);
  assert.deepEqual(rankBySpeed([b, c, a]).map((m) => m.name), ["A", "B", "C"]);
  assert.deepEqual(rankBySpeed([b, c, a], "slowest").map((m) => m.name), ["B", "A", "C"], "no results stays last");
  assert.equal(topPicks([b, a, c])[0].name, "A");
  assert.deepEqual(improvingQuickest([a, b]).map((m) => m.name), ["A"], "only people who improved");
  assert.ok(pickReasons(a).some((x) => /podium/.test(x)));
});
