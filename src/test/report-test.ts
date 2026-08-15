import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { readFile, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { FindingsStore } from "../tools/findings.js";
import { generateReport, renderMarkdown } from "../tools/report.js";
import type { ReviewFinding } from "../personas/types.js";

const tmpDir = path.join(os.tmpdir(), `paperraid-report-test-${randomUUID()}`);
const store = new FindingsStore(tmpDir);

function finding(severity: ReviewFinding["severity"], title: string): ReviewFinding {
  return {
    persona: "skeptic",
    severity,
    title,
    quote: "quote here",
    issue: "problem",
    suggestion: "fix",
  };
}

test("renderMarkdown contains verdict, priorities, and severity badges", async () => {
  const session = await store.createSession({
    title: "demo paper",
    pages: 14,
    words: 5130,
    sections: ["Abstract", "Conclusion"],
  });
  await store.saveFindings(session.id, "skeptic", [
    finding("critical", "Unsupported claim"),
    finding("minor", "Wording"),
  ]);
  await store.saveFindings(session.id, "methodologist", [finding("major", "No baseline")]);
  await store.setMeta(session.id, {
    verdict: "Major Revision",
    summary: "Needs work.",
    revisionList: ["Add baselines", "Disclose limitations"],
  });

  const md = renderMarkdown(await store.loadSession(session.id));
  assert.ok(md.includes("Final Verdict: Major Revision"));
  assert.ok(md.includes("**CRITICAL**"));
  assert.ok(md.includes("MINOR"));
  assert.ok(md.includes("Revision Priorities"));
  assert.ok(md.includes("1. Add baselines"));
  assert.ok(md.includes("Skeptic (2 findings)"));
  assert.ok(md.includes("Methodologist (1 finding)"));
  // no em dashes anywhere
  assert.ok(!md.includes("\u2014"), "report must not contain em dashes");
});

test("generateReport writes md + json files", async () => {
  const session = await store.createSession({ title: "x", pages: 1, words: 10, sections: [] });
  const outDir = path.join(tmpDir, "reports", session.id);
  const paths = await generateReport(await store.loadSession(session.id), outDir);

  const md = await readFile(paths.markdown, "utf8");
  const json = await readFile(paths.json, "utf8");
  assert.ok(md.startsWith("# PaperRaid Review Report"));
  const parsed = JSON.parse(json);
  assert.equal(parsed.id, session.id);
  assert.equal(parsed.paper.title, "x");
});

test("report works without meta verdict", async () => {
  const session = await store.createSession({ title: "y", pages: 1, words: 5, sections: [] });
  const md = renderMarkdown(await store.loadSession(session.id));
  assert.ok(md.includes("No meta-reviewer verdict recorded yet."));
});

test.after(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});
