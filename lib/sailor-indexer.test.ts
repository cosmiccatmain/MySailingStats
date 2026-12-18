import assert from "node:assert/strict";
import { test } from "node:test";
import { CURSOR_KEY, entriesFromResults, memoryStore, runIndexer, splitName, type IndexRegatta, type Source } from "./sailor-indexer";

const R: IndexRegatta = { id: "RG", name: "Sugar Bowl", start: "2026-11-26T05:00:00.000Z", hostClub: "USODA" };
const C = { id: "C1", name: "Opti Championship", method: "low_point" };

test("results become one row per sailor, skipper first, crew after", () => {
  const rows = entriesFromResults(
    {
      scoresByRegistration: [
        { registrationObject: { objectId: "a", firstName: "Sofia ", lastName: "Fantarella", participantNames: ["Sofia Fantarella"], clubName: "JK Sailing", sailNumber: 22853 } },
        { registrationObject: { objectId: "b", firstName: "Ana", lastName: "Ruiz", participantNames: ["Ana Ruiz", "Mary  Ann Smith"] } },
        { registrationObject: { objectId: "c", participantNames: ["Leo Park"] } },
        { registrationObject: {} },
      ],
    },
    R,
    C,
  );
  assert.deepEqual(
    rows.map((r) => [r.id, r.registration_id, r.role, r.first_name, r.last_name, r.sail]),
    [
      ["a", "a", "skipper", "Sofia", "Fantarella", "22853"],
      ["b", "b", "skipper", "Ana", "Ruiz", ""],
      ["b:2", "b", "crew", "Mary Ann", "Smith", ""],
      ["c", "c", "skipper", "Leo", "Park", ""],
    ],
  );
  assert.equal(rows[0].class_name, "Opti Championship");
  assert.equal(rows[0].host_club, "USODA");
  assert.deepEqual(splitName("Cher"), { first: "", last: "Cher" });
});

/** A fake Clubspot: regattas one day apart going back from `newest`, each with one sailor. */
function fakeSource(count: number, newest: number, opts: { fail?: Set<string> } = {}): Source & { calls: number } {
  const regs: IndexRegatta[] = Array.from({ length: count }, (_, i) => ({
    id: `R${i}`,
    name: i === 3 ? "TEMPLATE | Club Regatta" : `Regatta ${i}`,
    start: new Date(newest - i * 86_400_000).toISOString(),
    hostClub: "Club",
  }));
  const src = {
    calls: 0,
    async listRegattas(from: string, to: string, limit: number) {
      src.calls++;
      return regs.filter((r) => r.start >= from && r.start <= to).slice(0, limit);
    },
    async regattasById(ids: string[]) {
      return regs.filter((r) => ids.includes(r.id));
    },
    async regattaClasses(id: string) {
      if (opts.fail?.has(id)) throw new Error("boom");
      return [C];
    },
    async classResults(r: IndexRegatta) {
      return { scoresByRegistration: [{ registrationObject: { objectId: `${r.id}-x`, firstName: "Sailor", lastName: r.id } }] };
    },
  };
  return src;
}

test("a run refreshes recent regattas, then backfills back to the floor", async () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  const src = fakeSource(30, now - 3_600_000, { fail: new Set(["R20"]) });
  const store = memoryStore();
  const stats = await runIndexer(store, { budgetMs: 10_000, now, src, recentDays: 5, backfillBatch: 4, backfillFloor: new Date(now - 40 * 86_400_000).toISOString() });
  assert.equal(stats.recent, 5); // R0–R4 started in the last five days
  assert.equal(stats.backfilled, 25);
  assert.deepEqual(stats.outcomes, { indexed: 28, empty: 0, skipped: 1, failed: 1 });
  assert.equal(stats.backfillDone, true);
  assert.equal(store.regattas.get("R3")?.status, "skipped");
  assert.equal(store.regattas.get("R20")?.status, "failed");
  assert.equal(store.entries.get("R7-x")?.last_name, "R7");
  // A second run soon after has nothing new to read.
  const again = await runIndexer(store, { budgetMs: 10_000, now, src, recentDays: 5, backfillBatch: 4, backfillFloor: new Date(now - 40 * 86_400_000).toISOString() });
  assert.equal(again.recent + again.backfilled, 0);
});

test("out of time, the cursor only moves past regattas that were read", async () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  const src = fakeSource(20, now - 3_600_000);
  const store = memoryStore();
  await store.setState(CURSOR_KEY, new Date(now - 4 * 86_400_000).toISOString());
  // Pretend R5 and R6 are done already; a zero budget reads nothing new.
  await store.replaceRegatta({ regatta_id: "R5", regatta_name: "", start_date: "" }, []);
  await store.replaceRegatta({ regatta_id: "R6", regatta_name: "", start_date: "" }, []);
  const stats = await runIndexer(store, { budgetMs: 0, now, src, recentDays: 2 });
  assert.equal(stats.backfilled, 0);
  assert.equal(await store.getState(CURSOR_KEY), new Date(now - 4 * 86_400_000).toISOString());
});

test("many regattas starting at the same moment don't stall the backfill", async () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  const same = "2026-06-01T00:00:00.000Z";
  const regs = Array.from({ length: 5 }, (_, i) => ({ id: `S${i}`, name: `Series ${i}`, start: same, hostClub: "" }));
  const src: Source = {
    async listRegattas(from, to, limit) {
      return regs.filter((r) => r.start >= from && r.start <= to).slice(0, limit);
    },
    async regattasById() {
      return [];
    },
    async regattaClasses() {
      return [];
    },
    async classResults() {
      return {};
    },
  };
  const store = memoryStore();
  const stats = await runIndexer(store, { budgetMs: 5_000, now, src, backfillBatch: 5, backfillFloor: "2026-01-01T00:00:00.000Z" });
  assert.equal(stats.outcomes.empty, 5);
  assert.equal(stats.backfillDone, true);
});
