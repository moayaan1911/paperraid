/**
 * @notice Session model defaults.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../types/session.js";

test("createSession returns an empty session with every collection ready", () => {
  const session = createSession("pr-test", "Demo paper", "An idea about agents.");

  assert.equal(session.id, "pr-test");
  assert.equal(session.title, "Demo paper");
  assert.equal(session.idea, "An idea about agents.");
  assert.deepEqual(session.drafts, []);
  assert.deepEqual(session.references, []);
  assert.deepEqual(session.claims, []);
  assert.deepEqual(session.evidence, []);
  assert.deepEqual(session.ai_use, []);
  assert.deepEqual(session.reports, {});
});
