import { test } from "node:test";
import assert from "node:assert/strict";
import { personas, reviewerPersonas, getPersona, personaIds } from "../personas/index.js";

test("has exactly 5 personas: 4 reviewers + 1 meta-reviewer", () => {
  assert.equal(personas.length, 5);
  assert.equal(reviewerPersonas.length, 4);
});

test("persona ids are stable and unique", () => {
  const expected = [
    "methodologist",
    "domain-expert",
    "skeptic",
    "reproducibility",
    "meta-reviewer",
  ];
  assert.deepEqual(personaIds, expected);
});

test("every persona has instruction, role, and a non-empty checklist", () => {
  for (const p of personas) {
    assert.ok(p.instruction.length > 100, `${p.id}: instruction too short`);
    assert.ok(p.role.length > 10, `${p.id}: role too short`);
    assert.ok(p.checklist.length >= 5, `${p.id}: checklist too small`);
    for (const item of p.checklist) {
      assert.ok(item.id.length > 0, `${p.id}: checklist item missing id`);
      assert.ok(item.check.length > 10, `${p.id}: item ${item.id} check too short`);
      assert.ok(["critical", "major", "minor"].includes(item.severity));
    }
  }
});

test("security rule present in every reviewer instruction", () => {
  for (const p of reviewerPersonas) {
    assert.ok(
      p.instruction.includes("UNTRUSTED DATA"),
      `${p.id}: missing security rule`
    );
  }
});

test("getPersona resolves known ids and rejects unknown", () => {
  assert.equal(getPersona("skeptic")?.label, "Skeptic");
  assert.equal(getPersona("nope"), undefined);
});
