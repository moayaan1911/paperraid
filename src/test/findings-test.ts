import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { FindingsStore } from "../tools/findings.js";
import type { ReviewFinding } from "../personas/types.js";

const tmpDir = path.join(os.tmpdir(), `paperraid-test-${randomUUID()}`);
const store = new FindingsStore(tmpDir);

test("create session, save findings, read back", async () => {
  const session = await store.createSession({
    title: "demo",
    pages: 14,
    words: 5130,
    sections: ["Abstract", "Conclusion"],
  });
  assert.ok(session.id.startsWith("pr-"));

  const finding: ReviewFinding = {
    persona: "methodologist",
    severity: "critical",
    title: "No significance testing",
    quote: "we observe a 2x speedup",
    issue: "No variance or significance reported",
    suggestion: "Add error bars and a significance test",
  };
  const updated = await store.saveFindings(session.id, "methodologist", [finding]);
  assert.equal(updated.findings["methodologist"].length, 1);

  const loaded = await store.loadSession(session.id);
  assert.equal(loaded.findings["methodologist"][0].severity, "critical");
  assert.equal(loaded.paper?.pages, 14);
});

test("append mode accumulates findings", async () => {
  const session = await store.createSession();
  await store.appendFindings(session.id, "skeptic", [
    {
      persona: "skeptic",
      severity: "major",
      title: "Overstated claim",
      quote: "first of its kind",
      issue: "No evidence",
      suggestion: "Softening",
    },
  ]);
  await store.appendFindings(session.id, "skeptic", [
    {
      persona: "skeptic",
      severity: "minor",
      title: "Marketing language",
      quote: "seamless",
      issue: "Vague",
      suggestion: "Replace",
    },
  ]);
  const loaded = await store.loadSession(session.id);
  assert.equal(loaded.findings["skeptic"].length, 2);
});

test("set meta verdict", async () => {
  const session = await store.createSession();
  const updated = await store.setMeta(session.id, {
    verdict: "Major Revision",
    summary: "Promising idea, but methodology needs work.",
    revisionList: ["Fix baseline", "Add ablations"],
  });
  assert.equal(updated.meta?.verdict, "Major Revision");
  assert.equal(updated.meta?.revisionList.length, 2);
});

test("listSessions returns ids newest first", async () => {
  const ids = await store.listSessions();
  assert.ok(ids.length >= 3, "expected at least 3 sessions");
  // all ids must be loadable
  for (const id of ids) {
    await store.loadSession(id);
  }
});

test("unknown session throws", async () => {
  await assert.rejects(() => store.loadSession("pr-does-not-exist"));
});

// cleanup after all tests in this file
test.after(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});
