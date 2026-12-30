/**
 * @notice Unit tests for the idea-stage check: covered terms, gap terms, the empty-row note, the term cap, accents and punctuation, and the exact token rule that keeps it lexical.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const { computeIdeaCheck, MAX_IDEA_CHECK_TERMS } = await import("../core/ideas.js");

test("computeIdeaCheck: splits idea terms into covered and gap terms across titles and abstracts", () => {
  const check = computeIdeaCheck(["agent", "payments", "blockchain", "quantum"], [
    { title: "Agent payments on blockchain", abstract: "A study of agent wallets." },
    { title: "Unrelated work", abstract: "Nothing about the topic here." },
  ]);
  assert.deepEqual(check.idea_terms, ["agent", "payments", "blockchain", "quantum"]);
  assert.deepEqual(check.covered_terms, ["agent", "payments", "blockchain"]);
  assert.deepEqual(check.gap_terms, ["quantum"]);
  assert.equal(check.rows_checked, 2);
  assert.match(check.note, /3 of 4 idea terms/);
  assert.match(check.note, /quantum/);
  assert.match(check.note, /not a novelty score/);
});

test("computeIdeaCheck: no rows returns a plain note and puts every term in the gap", () => {
  const check = computeIdeaCheck(["agent", "payments"], []);
  assert.equal(check.rows_checked, 0);
  assert.deepEqual(check.covered_terms, []);
  assert.deepEqual(check.gap_terms, ["agent", "payments"]);
  assert.match(check.note, /no prior-work rows/);
});

test("computeIdeaCheck: caps the idea terms and is a lexical token match, not a stemmer", () => {
  const terms = Array.from({ length: 20 }, (_, index) => `term${index}`);
  const cap = computeIdeaCheck(terms, [{ title: "term0 term1" }]);
  assert.equal(cap.idea_terms.length, MAX_IDEA_CHECK_TERMS);
  assert.deepEqual(cap.covered_terms, ["term0", "term1"]);

  const singular = computeIdeaCheck(["agent"], [{ title: "Agents at work" }]);
  assert.deepEqual(singular.gap_terms, ["agent"], "lexical only: agents does not cover agent");

  const accents = computeIdeaCheck(["cafe"], [{ title: "Caf\u00e9 science" }]);
  assert.deepEqual(accents.covered_terms, ["cafe"]);

  const punctuation = computeIdeaCheck(["based"], [{ title: "An agent-based system" }]);
  assert.deepEqual(punctuation.covered_terms, ["based"]);
});
