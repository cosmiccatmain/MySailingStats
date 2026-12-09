import assert from "node:assert/strict";
import { test } from "node:test";
import { compact, hanName, identityKey, nameSplits, nicknameOf, sameSailorBySail, sameSurname, surnameVariants, transliterate } from "./names";

test("Chinese characters become pinyin, surname first", () => {
  assert.deepEqual(hanName("周艾希"), { surname: "zhou", given: ["ai", "xi"] });
  assert.deepEqual(hanName("欧阳娜娜"), { surname: "ouyang", given: ["na", "na"] });
  const { splits, latin } = nameSplits("周艾希", true, true);
  assert.equal(latin, "Aixi Zhou");
  assert.deepEqual(splits[0], { first: "ai xi", last: "zhou", why: "characters" });
});

test("deeper levels read a name more ways", () => {
  assert.equal(nameSplits("Zhou Aixi", false, false).splits.length, 1);
  const deep = nameSplits("Zhou Aixi", true, false).splits;
  assert.ok(deep.some((s) => s.last === "Zhou" && s.first === "Aixi"), "surname first");
  const particle = nameSplits("Anna van der Berg", true, false).splits;
  assert.ok(particle.some((s) => s.last === "van der Berg"));
  assert.ok(nameSplits("Juan Pablo Garcia", true, false).splits.some((s) => s.first === "Juan Pablo" && s.last === "Garcia"));
});

test("spellings of a surname", () => {
  const v = surnameVariants("Müller", true);
  for (const x of ["Müller", "Muller", "Mueller", "MUELLER"]) assert.ok(v.includes(x), x);
  assert.ok(surnameVariants("Smith-Jones", true).includes("Smith Jones"));
  assert.deepEqual(surnameVariants("smith", false), ["smith", "Smith", "SMITH"]);
  assert.ok(sameSurname("Mueller", "Müller"));
  assert.equal(transliterate("Иван Петров"), "Ivan Petrov");
});

test("one sailor, many spellings", () => {
  assert.equal(compact("Ai-Xi"), "aixi");
  assert.equal(identityKey("Zhou", "Aixi"), identityKey("Ai Xi", "Zhou"));
  assert.ok(nicknameOf("Will", "William"));
  assert.ok(!nicknameOf("Will", "Wilson"));
  assert.ok(sameSailorBySail({ first: "Aixi", last: "Zhou" }, { first: "Zhou", last: "Aixi" }));
  assert.ok(sameSailorBySail({ first: "William", last: "Hart" }, { first: "Will", last: "Hart" }));
  assert.ok(sameSailorBySail({ first: "Aixi", last: "Zhou" }, { first: "Aixi", last: "Zhuo" }), "a surname typo");
  assert.ok(!sameSailorBySail({ first: "Emma", last: "Hart" }, { first: "Jack", last: "Hart" }), "a sibling in the same boat");
});
