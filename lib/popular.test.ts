import assert from "node:assert/strict";
import { test } from "node:test";
import { EVENTS, mergePopular, pickEdition, trendingItems, type PopularItem } from "./popular";
import type { RegattaHit } from "./search";

const hit = (id: string, name: string, date: string, external = false): RegattaHit => ({
  id, name, date, club: "USODA", location: "", source: external ? "Regatta Network" : "Clubspot", url: external ? `https://rn/${id}` : `/regatta/${id}`, external,
});
const seed = (label: string) => EVENTS.find((e) => e.label === label)!;
const NOW = Date.parse("2026-12-07T12:00:00Z");

test("an event starting within six weeks links to the coming edition", () => {
  const hits = [
    hit("HRr7qDCsMO", "Open Orange Bowl Regatta", "2026-12-27T05:00:00.000Z"),
    hit("rn-31988", "2026 OPEN ORANGE BOWL REGATTA", "2026-12-27", true),
    hit("A4Wn9EUQfl", "Open Orange Bowl Regatta", "2025-12-29T05:00:00.000Z"),
    hit("AZrRw4Oqxb", "PRE Orange Bowl Training", "2026-12-20T07:00:00.000Z"),
    hit("OBY0sPyfw3", "Orange Bowl Sign-Up", "2026-12-01T04:00:00.000Z"),
  ];
  const e = pickEdition(hits, seed("Orange Bowl"), NOW)!;
  assert.equal(e.hit.id, "HRr7qDCsMO");
  assert.equal(e.when, "upcoming");
  assert.ok(e.distance > 19 && e.distance < 21);
});

test("otherwise the latest finished edition, skipping look-alikes", () => {
  const hits = [
    hit("lUgdYPewBC", "2026 Optimist US National Championship", "2026-07-29T04:00:00.000Z"),
    hit("JNA8itS6uR", "2026 Optimist Girls US National Championship", "2026-07-28T04:00:00.000Z"),
    hit("6liNHA2dyn", "2026 Optimist Team Race National Championship", "2026-09-18T04:00:00.000Z"),
    hit("lpbKBLocb2", "HKODA Open and National Championships 2026", "2026-10-16T16:00:00.000Z"),
    hit("BS95PL9HBf", "2025 Optimist US National Championship", "2025-07-31T04:00:00.000Z"),
  ];
  const e = pickEdition(hits, seed("Optimist Nationals"), NOW)!;
  assert.equal(e.hit.id, "lUgdYPewBC");
  assert.equal(e.when, "results");
  const trials = pickEdition(
    [hit("ziTTLe9K3Q", "2027 Optimist Team Trials", "2027-04-29T04:00:00.000Z"), hit("MJPltRlXPA", "2026 Optimist Team Trials", "2026-04-23T04:00:00.000Z"), hit("1ebj1f3qzs", "2021 Optimist Team Trials - Indication of Interest Registration", "2021-04-20T04:00:00.000Z")],
    seed("Optimist Team Trials"),
    NOW,
  )!;
  assert.equal(trials.hit.id, "MJPltRlXPA");
  assert.equal(pickEdition([hit("x", "Something else", "2026-01-01")], seed("Optimist Team Trials"), NOW), null);
});

test("trending terms come first, then timely events and busy clubs, without repeats", () => {
  const item = (label: string, kind: PopularItem["kind"]): PopularItem => ({ label, href: `/${label}`, kind, detail: "" });
  const trending = trendingItems([{ q: "Orange Bowl", kind: "regattas", searches: 12 }, { q: "22179", kind: "boats", searches: 5 }]);
  assert.equal(trending[1].kind, "Sail number");
  assert.match(trending[0].href, /via=popular/);
  const events = ["Orange Bowl 2026", "Optimist Nationals 2026", "Optimist Team Trials 2026", "Sunshine State 2026", "Opti Girls Nationals 2026", "Halloween Howl 2026", "Opti New Englands 2026"].map((l) => item(l, "Regatta"));
  const clubs = ["Annapolis Yacht Club", "California Yacht Club", "Coral Reef Yacht Club", "Lauderdale Yacht Club"].map((l) => item(l, "Club"));
  const out = mergePopular(trending, events, clubs, 9);
  assert.equal(out.length, 9);
  assert.deepEqual(out.slice(0, 2).map((x) => x.label), ["Orange Bowl", "22179"]);
  assert.ok(!out.some((x) => x.label === "Orange Bowl 2026"), "the event already trending isn't repeated");
  assert.equal(out.filter((x) => x.kind === "Club").length, 3);
  // With no search data yet, events and clubs fill the list.
  assert.equal(mergePopular([], events, clubs, 9).length, 9);
});
