import { test } from "node:test";
import assert from "node:assert/strict";
import { qualEventOf, qualificationsFrom } from "./qualifications";

test("recognises events you have to qualify for, by their Clubspot names", () => {
  assert.equal(qualEventOf("2027 Optimist Team Trials")?.id, "opti-trials");
  assert.equal(qualEventOf("2024 Citizens Private Bank Optimist Team Trials")?.id, "opti-trials");
  assert.equal(qualEventOf("2024 US Olympic Team Trials - Sailing (Men's & Women's Dinghy)")?.id, "olympic-trials");
  assert.equal(qualEventOf("USA Lightning Pan Am Trials ")?.id, "pan-am-trials");
  assert.equal(qualEventOf("2026 US Youth Championship")?.id, "us-youth");
  assert.equal(qualEventOf("Chubb U.S. Junior Championships - Bemis Trophy")?.id, "bemis");
  assert.equal(qualEventOf("2026 Optimist North American Championship")?.id, "opti-na");
});

test("clinics, training, expenses and qualifiers are not the event", () => {
  assert.equal(qualEventOf("BCS Team Trials Clinic"), null);
  assert.equal(qualEventOf("ODP2 @ TEAM TRIALS TRAINING | Seawanhaka Corinthian Yacht Club"), null);
  assert.equal(qualEventOf("Team Trials Expenses"), null);
  assert.equal(qualEventOf("NYCC Team Trials Series"), null);
  assert.equal(qualEventOf("Area B Bemis Qualifier"), null);
  assert.equal(qualEventOf("*Canceled* ODP2 East Coast | PRE-TEAM TRIALS TRAINING"), null);
  assert.equal(qualEventOf("USODA Nationals"), null); // open to everyone
});

test("registered for = qualified; raced = listed with the result; upcoming first", () => {
  const q = qualificationsFrom(
    [
      { regatta: "2026 Optimist Team Trials", date: "2026-04-23T12:00:00Z", place: 34, entrants: 260 },
      { regatta: "Spring Fling", date: "2026-05-01T12:00:00Z" },
    ],
    [{ regatta: "2027 Optimist Team Trials", date: "2027-04-29T12:00:00Z" }],
  );
  assert.deepEqual(
    q.map((x) => [x.year, x.status, x.place ?? null]),
    [
      [2027, "qualified", null],
      [2026, "raced", 34],
    ],
  );
});

test("one entry per event and year, keeping the scored result", () => {
  const q = qualificationsFrom(
    [
      { regatta: "2026 Optimist Team Trials", date: "2026-04-23T12:00:00Z" },
      { regatta: "2026 Optimist Team Trials", date: "2026-04-23T12:00:00Z", place: 12, entrants: 250 },
    ],
    [],
  );
  assert.equal(q.length, 1);
  assert.equal(q[0].place, 12);
});
