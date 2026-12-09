import assert from "node:assert/strict";
import { test } from "node:test";
import { passwordMatches } from "./admin-password";

test("admin password check", () => {
  assert.ok(passwordMatches("correct horse", "correct horse"));
  assert.ok(passwordMatches(" correct horse ", "correct horse"), "stray spaces are ignored");
  assert.ok(!passwordMatches("Correct horse", "correct horse"), "case matters");
  assert.ok(!passwordMatches("correct", "correct horse"));
  assert.ok(!passwordMatches("anything", undefined), "no password set: nobody gets in");
  assert.ok(!passwordMatches("", ""), "an empty setting never matches");
});
