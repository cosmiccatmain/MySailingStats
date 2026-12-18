import assert from "node:assert/strict";
import { test } from "node:test";
import { assess, costOf, nextLevel, resolveLevel } from "./search-levels";

test("prices rise with the level and Fast adds half", () => {
  assert.deepEqual([costOf("breeze", false), costOf("gust", false), costOf("gale", false), costOf("storm", false)], [50, 100, 200, 400]);
  assert.deepEqual([costOf("breeze", true), costOf("gust", true), costOf("gale", true), costOf("storm", true)], [75, 150, 300, 600]);
  assert.equal(nextLevel("gale"), "storm");
  assert.equal(nextLevel("storm"), "storm");
});

test("auto: easy searches stay cheap", () => {
  assert.equal(assess("22179").level, "breeze");
  assert.equal(assess("USA 22179").level, "breeze");
  assert.equal(assess("Margot McGeagh").level, "gust");
  assert.equal(assess("McGeagh").level, "gust");
  assert.equal(assess("Orange Bowl", "regattas").level, "gust");
});

test("auto: harder names cost more", () => {
  assert.equal(assess("Zhou Aixi").level, "gale", "possible surname-first name");
  assert.equal(assess("José Ramírez").level, "gale", "accents");
  assert.equal(assess("Anna van der Berg").level, "storm", "three names and a particle");
  assert.equal(assess("Ouyang Nana Zhou").level, "storm", "long Chinese name");
  assert.equal(assess("周艾希").level, "storm", "Chinese characters");
  assert.equal(assess("Иван Петров").level, "storm", "Cyrillic");
  assert.ok(assess("Zhou Aixi").reasons.includes("may be written surname first"));
});

test("a picked level is used as is", () => {
  assert.equal(resolveLevel("breeze", "周艾希"), "breeze");
  assert.equal(resolveLevel("auto", "周艾希"), "storm");
});

test("club searches use the words Clubspot indexes", async () => {
  const { clubSearchWords } = await import("./search");
  assert.deepEqual(clubSearchWords("Annapolis Yacht Club"), ["annapolis"]);
  assert.deepEqual(clubSearchWords("California YC"), ["california"]);
  assert.deepEqual(clubSearchWords("St. Francis Yacht Club"), ["st", "francis"]);
  assert.deepEqual(clubSearchWords("Yacht Club"), []);
});
