import { test } from "node:test";
import assert from "node:assert/strict";
import { classOf, classesSailed, CLASSES, isNotRacing } from "./classes";
import { fleetTier, isGreenFleet, noviceLabel, tierLabel } from "./fleets";

// Real fleet names from Clubspot entry lists.
const cases: [string, string, string?][] = [
  ["Opti Green Fleet", "optimist"],
  ["Optimist RWB", "optimist"],
  ["Opti Championship", "optimist"],
  ["0ptimist", "optimist"],
  ["Green Fleet", "optimist"],
  ["Red/White/Blue", "optimist"],
  ["C420", "420"],
  ["Club 420", "420"],
  ["I420", "420"],
  ["International 420", "420"],
  ["420 Green", "420"],
  ["ILCA 6 (Radial)", "ilca"],
  ["ILCA 4 (Laser 4.7)", "ilca"],
  ["Laser Radial / ILCA6", "ilca"],
  ["ILCA 7", "ilca"],
  ["29er", "29er"],
  ["RS Feva", "feva"],
  ["RS Tera Sport", "rs-tera"],
  ["O'pen Skiff", "opens-skiff"],
  ["Sabot C3", "sabot"],
  ["Sunfish", "sunfish"],
  ["CFJ", "fj"],
  ["Melges 15", "melges-15"],
  ["M15", "melges-15"],
  ["Melges 24", "melges-24"],
  ["MC Scow", "mc-scow"],
  ["E-Scow", "e-scow"],
  ["C-Scow", "c-scow"],
  ["J/24", "j24"],
  ["J22", "j22"],
  ["J/105 Fleet", "j105"],
  ["J70", "j70"],
  ["Flying Scot", "flying-scot"],
  ["Lightning", "lightning"],
  ["Hobie 16", "hobie"],
  ["2.4mR", "2.4mr"],
  ["iQFoil", "iqfoil"],
  ["Wing Foil", "wingfoil"],
  ["PHRF A", "handicap"],
  ["Non-Spinnaker", "handicap"],
  ["Spin A (PHRF < 106)", "handicap"],
  ["Star", "star"],
  ["A Fleet", "other"],
  ["Gold", "420", "Club 420 Midwinters"],
  ["Gold", "other", "Lone Star Regatta"],
  ["Silver", "ilca", "ILCA Youth Championship"],
];

test("classifies real fleet names", () => {
  for (const [fleet, want, regatta] of cases) assert.equal(classOf(fleet, regatta), want, `${fleet} @ ${regatta ?? ""}`);
});

test("covers at least the top 50 classes, with unique ids", () => {
  const oneDesign = CLASSES.filter((c) => c.category !== "handicap" && c.category !== "school");
  assert.ok(oneDesign.length >= 50, `${oneDesign.length} classes`);
  assert.equal(new Set(CLASSES.map((c) => c.id)).size, CLASSES.length);
});

test("Green is an Optimist fleet; a 420 novice fleet is called Novice", () => {
  assert.equal(isGreenFleet("Opti Green"), true);
  assert.equal(isGreenFleet("420 Green"), false);
  assert.equal(tierLabel("Opti Green Fleet"), "Green");
  assert.equal(tierLabel("420 Green"), "Novice");
  assert.equal(tierLabel("C420"), "Open");
  assert.equal(tierLabel("C420 Gold"), "Championship");
  assert.equal(fleetTier("Optimist RWB"), "rwb");
  assert.equal(fleetTier("C420 Blue"), "open"); // Red/White/Blue is an Opti split only
  assert.equal(noviceLabel([{ fleet: "Opti Green" }]), "Green fleet");
  assert.equal(noviceLabel([{ fleet: "420 Green" }]), "novice fleets");
});

test("lists the boats a sailor races, most first", () => {
  const got = classesSailed([{ fleet: "Opti Champ" }, { fleet: "C420" }, { fleet: "Optimist RWB" }, { fleet: "A fleet" }]);
  assert.deepEqual(got.map((c) => [c.name, c.count]), [["Optimist", 2], ["420", 1], ["Other boats", 1]]);
});

test("coach and spectator entries are not racing", () => {
  assert.equal(isNotRacing("Coach Registration"), true);
  assert.equal(isNotRacing("Withdrawn/Removed"), true);
  assert.equal(isNotRacing("Opti Champ"), false);
});

test("school results from Techscore are their own boats", () => {
  assert.equal(classOf("High school sailing (A division, skipper)", "Mallory Trophy"), "high-school");
  assert.equal(classOf("College sailing (B division, crew)", "Navy Fall Women's"), "college");
  assert.equal(fleetTier("High school sailing (A division, skipper)", "2026 Mallory Trophy"), "champ");
  assert.equal(fleetTier("College sailing (B division, crew)", "Navy Fall"), "open");
});
