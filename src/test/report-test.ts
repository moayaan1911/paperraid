/**
 * @notice Unit tests for generate_report: report files written under the reports dir, markdown sections, JSON shape and counts, ai_use rows with the drafted_by inference, the AI-use disclosure note, table caps, the draft diff line, the empty-session notes and the invalid session id error.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-report-"));

const { generateReport, buildAiUse, buildDisclosure, reportsDir } = await import("../core/report.js");
const { createSession } = await import("../types/session.js");

/**
 * Build a filled demo session with four claims (one supported, one not verified, two drafted and not in the tex yet), two drafts and every list populated.
 */
function demoSession() {
  const session = createSession("pr-report-demo", "Demo paper title", "An idea about agents on a public chain.");
  session.sections = [
    { name: "Introduction", text: "Agents need a rail. This claim is flagged. Drafted new sentence." },
    { name: "Method", text: "We measure one thing." },
  ];
  session.claims = [
    { id: "c1", sentence: "Agents need a rail.", ref_id: "10.1/a", status: "supported", draft_version: 1, in_tex: true },
    { id: "c2", sentence: "This claim is flagged.", ref_id: "10.1/b", status: "not_verified", draft_version: 1, in_tex: true },
    { id: "c3", sentence: "Drafted new sentence.", ref_id: "10.1/a", status: "supported", draft_version: 1, in_tex: false },
    { id: "c4", sentence: "Not in any section yet.", ref_id: "10.1/c", status: "supported", draft_version: 1, in_tex: false },
  ];
  session.evidence = [
    { claim_id: "c1", ref_id: "10.1/a", source_id: "arxiv", passage: "agents need a rail to settle", url: "https://example.org/a", text_hash: "h1", verdict: "supported", checked_at: "2026-12-30T00:00:00.000Z", draft_version: 1 },
    { claim_id: "c2", ref_id: "10.1/b", source_id: "none", passage: "", url: "", text_hash: "", verdict: "not_verified", checked_at: "2026-12-30T00:00:00.000Z", draft_version: 1, note: "paywalled" },
  ];
  session.references = [
    { id: "a", raw: "@article{a}", title: "A real paper", year: 2026, doi: "10.1/a", status: "found" },
    { id: "b", raw: "@misc{b}", title: "B paper", year: 2025, doi: "10.1/b", status: "not_found", note: "404" },
  ];
  session.findings = [
    { persona: "skeptic", id: "f-1", claim_id: "c1", severity: "major", quote: "Agents need a rail.", issue: "overreach", fix: "soften the sentence" },
  ];
  session.prior_work = [
    { doi: "10.1/p1", title: "Prior one", year: 2026, venue: "arXiv", overlap_note: "shares 3 of 6 idea terms" },
    { doi: "10.1/p2", title: "Prior two", year: 2025, venue: "Proceedings of Tests", overlap_note: "no idea terms in the title or abstract" },
  ];
  session.idea_check = {
    idea_terms: ["agents", "public", "chain"],
    covered_terms: ["agents"],
    gap_terms: ["public", "chain"],
    rows_checked: 2,
    note: "idea check: 1 of 3 idea terms appear in at least one of the 2 closest works",
  };
  session.venues = [
    { name: "Journal of Agent Payments", type: "journal", fee_route: "no APC", fit: "2 of the prior-work rows were published here", prior_work_rows: 2 },
  ];
  session.drafts = [
    {
      version: 1,
      created: "2026-12-30T00:00:00.000Z",
      source: "human",
      snapshot: {
        claims: [
          { id: "c1", sentence: "Agents need a rail.", ref_id: "10.1/a", status: "not_verified" },
          { id: "c2", sentence: "This claim is flagged.", ref_id: "10.1/b", status: "not_verified" },
        ],
        reference_ids: ["a", "b"],
        section_names: ["Introduction", "Method"],
      },
    },
    {
      version: 2,
      created: "2026-12-30T01:00:00.000Z",
      source: "human",
      consistency: {
        abstract_found: true,
        tables_found: 1,
        abstract_numbers: 3,
        in_tables: 2,
        in_body_only: 0,
        missing_count: 1,
        missing: [{ number: "42", context: "we measured 42 agents" }],
        notes: [],
      },
    },
  ];
  return session;
}

test("generateReport: writes markdown and JSON, counts are right, ai_use is inferred per section, disclosure names the drafted sections", async () => {
  const session = demoSession();
  const result = await generateReport(session);

  assert.equal(result.counts.claims, 4);
  assert.equal(result.counts.claims_supported, 3);
  assert.equal(result.counts.claims_not_verified, 1);
  assert.equal(result.counts.evidence, 2);
  assert.equal(result.counts.references, 2);
  assert.equal(result.counts.prior_work, 2);
  assert.equal(result.counts.findings, 1);
  assert.equal(result.counts.venues, 1);
  assert.equal(result.counts.drafts, 2);
  assert.equal(result.counts.sections, 2);

  assert.equal(result.markdown_path, path.join(reportsDir(), "pr-report-demo.md"));
  assert.equal(result.json_path, path.join(reportsDir(), "pr-report-demo.json"));
  assert.equal(existsSync(result.markdown_path), true);
  assert.equal(existsSync(result.json_path), true);
  const markdown = readFileSync(result.markdown_path, "utf8");
  assert.equal(markdown, session.reports.markdown);
  assert.equal(result.markdown_chars, markdown.length);
  assert.ok(markdown.startsWith("# PaperRaid report: Demo paper title"));

  for (const heading of [
    "## Idea",
    "## At a glance",
    "## Prior work",
    "## Idea check",
    "## Claims",
    "## Evidence ledger",
    "## References",
    "## Findings",
    "## Drafts",
    "## Venues",
    "## AI use disclosure",
  ]) {
    assert.ok(markdown.includes(heading), `missing heading ${heading}`);
  }

  // ai_use: Introduction holds c1, c2 and c3 (one of them drafted, so mixed); c4 is drafted and in no section yet
  assert.deepEqual(result.ai_use, [
    { section: "Introduction", drafted_by: "mixed", verified_count: 2, unverified_count: 1 },
    { section: "(drafted, not in the .tex yet)", drafted_by: "agent", verified_count: 1, unverified_count: 0 },
  ]);
  assert.deepEqual(session.ai_use, result.ai_use);

  assert.match(result.disclosure, /In this session 4 cited sentences were recorded: 3 were verified against a fetched passage \(supported\) and 1 stayed \[UNVERIFIED\] or unsupported\./);
  assert.match(result.disclosure, /Sections holding agent-drafted cited sentences: Introduction \(mixed\), \(drafted, not in the \.tex yet\) \(agent\)\./);
  assert.match(result.disclosure, /drafted_by is inferred from the claim ledger/);
  assert.ok(markdown.includes(result.disclosure));

  const json = JSON.parse(session.reports.json ?? "{}");
  assert.equal(json.session_id, "pr-report-demo");
  assert.equal(json.counts.claims, 4);
  assert.equal(json.ai_use.length, 2);
  assert.equal(json.disclosure, result.disclosure);
  assert.equal(json.claims.length, 4);
  assert.equal(json.drafts.length, 2);
  assert.equal(json.idea_check.gap_terms.length, 2);

  // the abstract number check and the draft diff are printed from the latest draft
  assert.ok(markdown.includes("Abstract number check on the latest draft: 3 numbers in the abstract, 2 found in tables, 1 missing."));
  assert.ok(markdown.includes("- missing: 42"));
  assert.ok(markdown.includes("Draft diff v1 to v2:"));
  assert.match(markdown, /fixed 1/);
});

test("generateReport: long tables are capped with a note, and the markdown has no em dash", async () => {
  const session = createSession("pr-report-big", "Big", "Idea");
  session.claims = Array.from({ length: 70 }, (_, index) => ({
    id: `k-${index}`,
    sentence: `Sentence number ${index}`,
    ref_id: `10.1/${index}`,
    status: "supported" as const,
    draft_version: 1,
    in_tex: true,
  }));
  session.references = Array.from({ length: 65 }, (_, index) => ({
    id: `r${index}`,
    raw: "@misc{}",
    title: `Reference ${index}`,
    year: 2026,
    status: "found" as const,
  }));
  const result = await generateReport(session);
  const markdown = session.reports.markdown ?? "";
  assert.ok(markdown.includes("(+10 more claims in the session)"));
  assert.ok(markdown.includes("(+5 more references in the session)"));
  assert.equal(markdown.includes("\u2014"), false, "report must not contain an em dash");
  assert.equal(markdown.includes("\u2013"), false, "report must not contain an en dash");
});

test("generateReport: an empty session still produces a report with plain notes, and an unsafe id is refused", async () => {
  const empty = createSession("pr-report-empty");
  const result = await generateReport(empty);
  assert.ok(result.notes.some((note) => note.includes("no claims in the session")));
  assert.ok(result.notes.some((note) => note.includes("no drafts in the session")));
  const emptyMarkdown = empty.reports.markdown ?? "";
  assert.ok(emptyMarkdown.includes("(no claims in the session yet)"));
  assert.ok(emptyMarkdown.includes("(no prior-work rows yet: run find_prior_work)"));
  assert.equal(result.counts.claims, 0);
  assert.equal(result.ai_use.length, 0);

  const bad = createSession("../escape");
  await assert.rejects(() => generateReport(bad), /invalid session id/);
});

test("buildAiUse: a sentence with a cite command in the section text still matches the claim", () => {
  const session = createSession("pr-report-cite", "T", "I");
  session.sections = [{ name: "Introduction", text: "Agents need a rail \\cite{smith2024} today." }];
  session.claims = [
    { id: "c1", sentence: "Agents need a rail today.", ref_id: "smith2024", status: "supported", draft_version: 1, in_tex: true },
    { id: "c2", sentence: "A sentence not present anywhere.", ref_id: "smith2024", status: "unchecked", draft_version: 1, in_tex: true },
  ];
  const rows = buildAiUse(session);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { section: "Introduction", drafted_by: "human", verified_count: 1, unverified_count: 0 });
  assert.deepEqual(rows[1], { section: "(claim text not found in the stored sections)", drafted_by: "human", verified_count: 0, unverified_count: 1 });
});

test("buildAiUse: a section with no drafted claims counts as human, and claims outside any section get their own row", () => {
  const session = createSession("pr-report-aiuse", "T", "I");
  session.sections = [{ name: "Intro", text: "One sentence here." }];
  session.claims = [
    { id: "a", sentence: "One sentence here.", status: "supported", draft_version: 1, in_tex: true },
    { id: "b", sentence: "Only drafted.", status: "not_verified", draft_version: 1, in_tex: false },
  ];
  const rows = buildAiUse(session);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { section: "Intro", drafted_by: "human", verified_count: 1, unverified_count: 0 });
  assert.deepEqual(rows[1], { section: "(drafted, not in the .tex yet)", drafted_by: "agent", verified_count: 0, unverified_count: 1 });
  const disclosure = buildDisclosure(session, rows);
  assert.match(disclosure, /2 cited sentences were recorded: 1 were verified/);
});
