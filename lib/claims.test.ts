import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanClaim, compareClaim, techscoreSlug } from "./claims";

test("claims are tidied and checked", () => {
  const c = cleanClaim({ name: "  Margot   McGeagh ", relationship: "parent", sail: " 22179 ", club: "Annapolis YC", techscore: "https://scores.hssailing.org/sailors/margot-mcgeagh/" });
  assert.ok(!("error" in c));
  if ("error" in c) return;
  assert.equal(c.sailor_name, "Margot McGeagh");
  assert.equal(c.sailor_key, "margot mcgeagh");
  assert.equal(c.sail_number, "22179");
  assert.equal(c.techscore_slug, "margot-mcgeagh");
  assert.equal(c.home_club, "Annapolis YC");
  assert.equal(c.team_key, "annapolis yacht club", "matches the club's team however it's spelled");
  const ok = { sail: "22179", club: "Annapolis Yacht Club" };
  assert.ok("error" in cleanClaim({ ...ok, name: "Margot", relationship: "self" }), "needs a full name");
  assert.ok("error" in cleanClaim({ ...ok, name: "Margot McGeagh", relationship: "owner" as never }));
  assert.ok("error" in cleanClaim({ ...ok, name: "Margot McGeagh", relationship: "self", techscore: "https://example.com/not a profile" }));
  assert.ok("error" in cleanClaim({ name: "Margot McGeagh", relationship: "self", club: "AYC" }), "sailors verify with a sail number");
  assert.ok("error" in cleanClaim({ name: "Margot McGeagh", relationship: "self", sail: "22179" }), "and a team");
  assert.ok("error" in cleanClaim({ name: "Margot McGeagh", relationship: "self", sail: "not a number", club: "AYC" }));
  assert.ok(!("error" in cleanClaim({ name: "Coach Person", relationship: "coach", club: "AYC" })), "coaches need only a team");
  assert.equal(techscoreSlug("christopher-small"), "christopher-small");
  assert.equal(techscoreSlug(""), null);
});

test("claim details are compared with public results", () => {
  const found = { sails: ["USA 22179", "21004"], clubs: ["Annapolis Yacht Club"] };
  assert.deepEqual(compareClaim({ sail_number: "22179", home_club: "Annapolis YC" }, found), { sail: true, club: true });
  assert.deepEqual(compareClaim({ sail_number: "999", home_club: "Severn Sailing Association" }, found), { sail: false, club: false });
  assert.deepEqual(compareClaim({ sail_number: null, home_club: null }, found), { sail: null, club: null });
  assert.deepEqual(compareClaim({ sail_number: "22179", home_club: "AYC" }, { sails: [], clubs: [] }), { sail: null, club: null }, "nothing to compare with");
});
