/**
 * @notice Tests for 4A: draft snapshots, verdict carry-forward, compare_drafts buckets, the abstract number consistency check (planted mismatch, rounding tolerance, citation keys ignored) and fuzz invariants.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-compare-"));

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.resolve(here, "..", "index.js");

const { checkAbstractNumbers, cleanForNumbers, extractNumbers, findAbstract, findTables, numbersMatch } = await import(
  "../core/consistency.js"
);
const { compareDrafts, captureDraftSnapshot, carryVerdictsForward } = await import("../core/drafts.js");
const { loadFromTex } = await import("../core/load.js");
const { loadOrCreateSession, saveSession } = await import("../util/session.js");
const { createSession } = await import("../types/session.js");

const BIB = `@article{smith2024, title={A Real Paper}, author={Smith, Jane}, year={2024}, doi={10.1000/xyz}}
@misc{jones2023, title={A Blog}, author={Jones, Ada}, year={2023}, url={https://example.com}}`;

const TEX_1 = String.raw`\section{Intro}
Alpha sentence one \cite{smith2024}.
Beta sentence two \cite{jones2023}.
Gamma sentence three \cite{smith2024}.`;

const TEX_2 = String.raw`\section{Intro}
Alpha sentence one \cite{smith2024}.
Beta sentence two revised \cite{jones2023}.
Delta sentence four \cite{jones2023}.`;

const TEX_MISMATCH = String.raw`\documentclass{article}
\begin{document}
\begin{abstract}
We report 92.4\% accuracy on the benchmark, with 12 participants and 3 seeds.
\end{abstract}
\section{Results}
Our system reaches 89.1\% accuracy. We use 12 participants and 3 seeds.
\begin{table}
\begin{tabular}{lc}
Method & Accuracy \\
Ours & 89.1\% \\
\end{tabular}
\end{table}
\end{document}`;

const TEX_CONSISTENT = String.raw`\documentclass{article}
\begin{document}
\begin{abstract}
Our system reaches 89.1\% accuracy with 12 participants.
\end{abstract}
\section{Results}
Our system reaches 89.1\% accuracy. We use 12 participants.
\begin{table}
\begin{tabular}{lc}
Method & Accuracy \\
Ours & 89.1\% \\
\end{tabular}
\end{table}
\end{document}`;

test("extractNumbers reads decimals and thousands, skips words and citation keys", () => {
  const tokens = extractNumbers("We report 92.4\\% on 1,234 items with x402 and H100 \\cite{smith2020}.");
  const raws = tokens.map((t) => t.raw);
  assert.deepEqual(raws, ["92.4", "1,234"]);
  assert.equal(tokens[0]!.value, 92.4);
  assert.equal(tokens[0]!.decimals, 1);
  assert.equal(tokens[1]!.value, 1234);
  assert.equal(tokens[1]!.decimals, 0);
  assert.ok(!cleanForNumbers("\\cite{smith2020}").includes("2020"));
});

test("numbersMatch rounds to the lower precision: 92.4 matches 92.41 but not 89.1", () => {
  const a = extractNumbers("92.4")[0]!;
  const b = extractNumbers("92.41")[0]!;
  const c = extractNumbers("89.1")[0]!;
  assert.equal(numbersMatch(a, b), true);
  assert.equal(numbersMatch(a, c), false);
  assert.equal(numbersMatch(extractNumbers("1,234")[0]!, extractNumbers("1234")[0]!), true);
});

test("findAbstract reads both the environment and the command form", () => {
  const env = findAbstract("\\begin{document}\\begin{abstract}Hello 1\\end{abstract}\\section{A}x\\end{document}");
  assert.ok(env);
  assert.equal(env!.text.trim(), "Hello 1");
  const cmd = findAbstract("\\abstract{Short {nested} abstract}\\section{A}x");
  assert.ok(cmd);
  assert.equal(cmd!.text, "Short {nested} abstract");
  assert.equal(findAbstract("\\section{A} no abstract here"), null);
});

test("findTables finds a table float and a bare tabular", () => {
  const float = findTables("\\begin{table}[h]\\begin{tabular}{lc}a & b\\end{tabular}\\end{table}");
  assert.equal(float.length, 1);
  const bare = findTables("text \\begin{tabular}{cc}1 & 2\\end{tabular} tail");
  assert.equal(bare.length, 1);
  assert.equal(findTables("no tables at all").length, 0);
});

test("planted mismatch: abstract says 92.4 but the body and the table say 89.1", () => {
  const report = checkAbstractNumbers(TEX_MISMATCH);
  assert.equal(report.abstract_found, true);
  assert.equal(report.tables_found, 1);
  assert.equal(report.abstract_numbers, 3);
  assert.equal(report.in_tables, 0);
  assert.equal(report.in_body_only, 2);
  assert.equal(report.missing_count, 1);
  assert.equal(report.missing[0]!.number, "92.4");
  assert.ok(report.missing[0]!.context.includes("accuracy"));
  assert.ok(report.missing[0]!.context.length <= 240);
});

test("consistent abstract: every abstract number appears in a table or the body", () => {
  const report = checkAbstractNumbers(TEX_CONSISTENT);
  assert.equal(report.abstract_found, true);
  assert.equal(report.tables_found, 1);
  assert.equal(report.abstract_numbers, 2);
  assert.equal(report.in_tables, 1);
  assert.equal(report.in_body_only, 1);
  assert.equal(report.missing_count, 0);
  assert.deepEqual(report.missing, []);
});

test("rounding tolerance: abstract 92.4 matches a table value 92.41", () => {
  const tex = String.raw`\begin{document}
\begin{abstract}We reach 92.4\% accuracy.\end{abstract}
\section{Results}
\begin{table}\begin{tabular}{lc}Ours & 92.41\% \\\end{tabular}\end{table}
\end{document}`;
  const report = checkAbstractNumbers(tex);
  assert.equal(report.missing_count, 0);
  assert.equal(report.in_tables, 1);
});

test("no abstract and no tables produce honest notes instead of a throw", () => {
  const noAbstract = checkAbstractNumbers("\\section{A} text 42 \\end{document}");
  assert.equal(noAbstract.abstract_found, false);
  assert.equal(noAbstract.abstract_numbers, 0);
  assert.ok(noAbstract.notes.some((n) => n.includes("no abstract found")));
  const noTables = checkAbstractNumbers("\\begin{document}\\begin{abstract}We use 5 seeds.\\end{abstract}\\section{A}We use 5 seeds.\\end{document}");
  assert.equal(noTables.abstract_found, true);
  assert.equal(noTables.tables_found, 0);
  assert.equal(noTables.missing_count, 0);
  assert.ok(noTables.notes.some((n) => n.includes("no table environment")));
});

test("load_paper attaches the consistency report and notes a planted mismatch", () => {
  const result = loadFromTex({ tex: TEX_MISMATCH, bib: BIB, title: "Mismatch paper" });
  const report = result.session.drafts[0]!.consistency;
  assert.ok(report);
  assert.equal(report!.missing_count, 1);
  assert.equal(report!.missing[0]!.number, "92.4");
  assert.ok(result.summary.notes.some((n) => n.includes("abstract check: 1 number")));
  assert.ok(result.summary.notes.some((n) => n.includes("92.4")));
});

test("compare_drafts buckets on a hand built session", () => {
  const s = createSession("pr-cmp-unit", "Unit");
  s.drafts = [
    {
      version: 1,
      created: "2026-12-30T00:00:00.000Z",
      source: "human",
      snapshot: {
        claims: [
          { id: "c1", sentence: "One.", ref_id: "a", status: "unsupported" },
          { id: "c2", sentence: "Two.", ref_id: "a", status: "supported" },
          { id: "c3", sentence: "Three.", ref_id: "a", status: "unsupported" },
          { id: "c4", sentence: "Four.", ref_id: "a", status: "not_verified" },
          { id: "c5", sentence: "Five.", ref_id: "a", status: "supported" },
          { id: "c6", sentence: "Six.", ref_id: "a", status: "supported" },
          { id: "c7", sentence: "Seven.", ref_id: "a", status: "unchecked" },
        ],
        reference_ids: ["a", "b"],
        section_names: ["Intro"],
      },
    },
    {
      version: 2,
      created: "2026-12-30T00:01:00.000Z",
      source: "human",
      consistency: {
        abstract_found: true,
        tables_found: 1,
        abstract_numbers: 3,
        in_tables: 1,
        in_body_only: 1,
        missing_count: 1,
        missing: [{ number: "92.4", context: "We report 92.4 accuracy." }],
        notes: [],
      },
    },
  ];
  s.claims = [
    { id: "c1", sentence: "One.", ref_id: "a", status: "supported", draft_version: 2, in_tex: true },
    { id: "c2", sentence: "Two.", ref_id: "a", status: "not_verified", draft_version: 2, in_tex: true },
    { id: "c3", sentence: "Three.", ref_id: "a", status: "unsupported", draft_version: 2, in_tex: true },
    { id: "c6", sentence: "Six.", ref_id: "a", status: "supported", draft_version: 2, in_tex: true },
    { id: "c7", sentence: "Seven.", ref_id: "a", status: "supported", draft_version: 2, in_tex: true },
    { id: "c8", sentence: "Eight.", ref_id: "a", status: "unsupported", draft_version: 2, in_tex: true },
    { id: "c9", sentence: "Nine.", ref_id: "a", status: "unchecked", draft_version: 2, in_tex: true },
    { id: "c10", sentence: "Ten.", ref_id: "a", status: "supported", draft_version: 2, in_tex: true },
  ];
  s.references = [
    { id: "a", raw: "A", status: "unchecked" },
    { id: "c", raw: "C", status: "unchecked" },
  ];

  const result = compareDrafts(s);
  assert.equal(result.from_version, 1);
  assert.equal(result.to_version, 2);
  assert.deepEqual(result.counts, {
    claims_from: 7,
    claims_to: 8,
    added: 3,
    removed: 2,
    common: 5,
    fixed: 3,
    newly_broken: 2,
    still_open: 1,
    new_unchecked: 1,
  });
  assert.deepEqual(result.fixed.map((c) => c.claim_id).sort(), ["c1", "c4", "c7"]);
  assert.equal(result.fixed.find((c) => c.claim_id === "c4")!.now, "absent");
  assert.deepEqual(result.newly_broken.map((c) => c.claim_id).sort(), ["c2", "c8"]);
  assert.deepEqual(result.still_open.map((c) => c.claim_id), ["c3"]);
  assert.deepEqual(result.new_unchecked.map((c) => c.claim_id), ["c9"]);
  assert.deepEqual(result.references.added, ["c"]);
  assert.deepEqual(result.references.removed, ["b"]);
  assert.equal(result.consistency!.missing_count, 1);
  assert.ok(result.notes.some((n) => n.includes("abstract check: 1 number")));
});

test("compare_drafts caps long buckets and says how many rows were left out", () => {
  const s = createSession("pr-cmp-cap", "Cap");
  const claims = Array.from({ length: 40 }, (_, i) => ({
    id: `c${i}`,
    sentence: `Sentence number ${i} here.`,
    ref_id: "a",
    status: "unsupported" as const,
  }));
  s.drafts = [
    { version: 1, created: "2026-12-30T00:00:00.000Z", source: "human", snapshot: { claims: [], reference_ids: [], section_names: [] } },
    { version: 2, created: "2026-12-30T00:01:00.000Z", source: "human" },
  ];
  s.claims = claims.map((c) => ({ ...c, draft_version: 2, in_tex: true }));
  const result = compareDrafts(s);
  assert.equal(result.counts.newly_broken, 40);
  assert.equal(result.newly_broken.length, 25);
  assert.ok(result.notes.some((n) => n.includes("15 more newly broken claims not shown")));
});

test("compare_drafts rejects bad versions and missing snapshots with clear messages", () => {
  const s = createSession("pr-cmp-err", "Err");
  assert.throws(() => compareDrafts(s), /no drafts in the session/);
  s.drafts = [
    { version: 1, created: "2026-12-30T00:00:00.000Z", source: "human" },
    { version: 2, created: "2026-12-30T00:01:00.000Z", source: "human" },
  ];
  assert.throws(() => compareDrafts(s), /no saved claim snapshot/);
  assert.throws(() => compareDrafts(s, { fromVersion: 2, toVersion: 2 }), /must be different/);
  assert.throws(() => compareDrafts(s, { fromVersion: 3, toVersion: 2 }), /must be lower/);
  assert.throws(() => compareDrafts(s, { fromVersion: 1, toVersion: 9 }), /draft version 9 not found/);
  assert.throws(() => compareDrafts(s, { fromVersion: 0.5, toVersion: 2 }), /whole numbers/);
});

test("load_paper twice snapshots draft 1, carries the verdict and diffs the drafts", () => {
  const first = loadFromTex({ tex: TEX_1, bib: BIB, title: "Compare fixture" });
  const sessionId = first.summary.session_id;
  assert.equal(first.summary.draft_version, 1);

  const saved = loadOrCreateSession(sessionId);
  const alpha = saved.claims.find((c) => c.sentence.includes("Alpha"))!;
  const beta = saved.claims.find((c) => c.sentence.includes("Beta"))!;
  const gamma = saved.claims.find((c) => c.sentence.includes("Gamma"))!;
  alpha.status = "supported";
  beta.status = "unsupported";
  gamma.status = "supported";
  saved.evidence.push({
    claim_id: alpha.id,
    ref_id: alpha.ref_id ?? "smith2024",
    source_id: "test",
    passage: "alpha passage",
    url: "https://example.com/a",
    text_hash: "hash-a",
    verdict: "supported",
    checked_at: "2026-12-30T00:00:00.000Z",
    draft_version: 1,
  });
  saveSession(saved);

  const second = loadFromTex({ tex: TEX_2, bib: BIB, session_id: sessionId });
  assert.equal(second.summary.draft_version, 2);

  const after = loadOrCreateSession(sessionId);
  assert.equal(after.drafts[0]!.snapshot?.claims.length, 3);
  assert.equal(after.drafts[0]!.snapshot?.claims.find((c) => c.id === beta.id)?.status, "unsupported");
  const alphaAfter = after.claims.find((c) => c.sentence.includes("Alpha"))!;
  assert.equal(alphaAfter.status, "supported");

  const result = compareDrafts(after);
  assert.equal(result.counts.claims_from, 3);
  assert.equal(result.counts.claims_to, 3);
  assert.equal(result.counts.added, 2);
  assert.equal(result.counts.removed, 2);
  assert.equal(result.counts.common, 1);
  assert.equal(result.counts.fixed, 1);
  assert.equal(result.fixed[0]!.claim_id, beta.id);
  assert.equal(result.fixed[0]!.now, "absent");
  assert.equal(result.counts.new_unchecked, 2);
  assert.equal(result.counts.newly_broken, 0);
  assert.equal(result.counts.still_open, 0);
});

test("captureDraftSnapshot does not overwrite an existing snapshot and carryVerdictsForward reads the ledger", () => {
  const s = createSession("pr-cmp-snap", "Snap");
  assert.equal(captureDraftSnapshot(s), false);
  s.drafts = [{ version: 1, created: "2026-12-30T00:00:00.000Z", source: "human" }];
  s.claims = [{ id: "c1", sentence: "A.", ref_id: "r", status: "unchecked", draft_version: 1, in_tex: true }];
  s.references = [{ id: "r", raw: "R", status: "unchecked" }];
  s.sections = [{ name: "Intro", text: "A." }];
  assert.equal(captureDraftSnapshot(s), true);
  assert.equal(captureDraftSnapshot(s), false);
  assert.deepEqual(s.drafts[0]!.snapshot?.reference_ids, ["r"]);
  s.evidence = [
    {
      claim_id: "c1",
      ref_id: "r",
      source_id: "test",
      passage: "p",
      url: "u",
      text_hash: "h",
      verdict: "unsupported",
      checked_at: "2026-12-30T00:00:00.000Z",
      draft_version: 1,
    },
  ];
  const fresh = [{ id: "c1", sentence: "A.", ref_id: "r", status: "unchecked" as const, draft_version: 2, in_tex: true }];
  assert.equal(carryVerdictsForward(s, fresh), 1);
  assert.equal(fresh[0]!.status, "unsupported");
});

test("fuzz: random text never throws and the consistency counts always add up", () => {
  const alphabet = ["a", " ", "1", "9", ".", ",", "%", "{", "}", "\\", "\\cite{x2020}", "x402", "\n", "(", ")", "-"];
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 300; i += 1) {
    const len = Math.floor(rand() * 200);
    let text = "";
    for (let j = 0; j < len; j += 1) text += alphabet[Math.floor(rand() * alphabet.length)];
    const tokens = extractNumbers(text);
    assert.ok(Array.isArray(tokens));
    const report = checkAbstractNumbers(text);
    assert.equal(report.in_tables + report.in_body_only + report.missing_count, report.abstract_numbers);
    assert.equal(report.missing_count >= report.missing.length, true);
  }
});

test("fuzz: generated abstracts with a planted wrong number are always flagged", () => {
  for (let i = 0; i < 40; i += 1) {
    const good = 10 + i * 3.25;
    const bad = good + 7.5;
    const tex = `\\begin{document}\n\\begin{abstract}We reach ${good} points on the test.\n\\end{abstract}\n\\section{R}We reach ${good} points.\n\\begin{table}\\begin{tabular}{c}${good} \\\\ \\end{tabular}\\end{table}\n\\end{document}`;
    const report = checkAbstractNumbers(tex);
    assert.equal(report.missing_count, 0, `good value ${good} flagged`);
    const wrong = tex.replace(`We reach ${good} points on the test.`, `We reach ${bad} points on the test.`);
    const flagged = checkAbstractNumbers(wrong);
    assert.equal(flagged.missing_count, 1, `planted value ${bad} not flagged`);
    assert.equal(flagged.missing[0]!.number, String(bad));
  }
});

async function withClient<T>(run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ name: "paperraid-compare-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    stderr: "ignore",
    env: { ...process.env, PAPERRAID_HOME: process.env.PAPERRAID_HOME ?? "" },
  });
  await client.connect(transport);
  try {
    return await run(client);
  } finally {
    await client.close();
  }
}

test("stdio: compare_drafts tool works over MCP and returns clean errors", async () => {
  const first = loadFromTex({ tex: TEX_1, bib: BIB, title: "Stdio compare", session_id: "pr-cmp-stdio" });
  assert.equal(first.summary.draft_version, 1);
  loadFromTex({ tex: TEX_2, bib: BIB, session_id: "pr-cmp-stdio" });

  await withClient(async (client) => {
    const listed = await client.listTools();
    const tool = listed.tools.find((t) => t.name === "compare_drafts");
    assert.ok(tool);
    assert.ok((tool!.description ?? "").length > 40);

    const ok = await client.callTool({ name: "compare_drafts", arguments: { session_id: "pr-cmp-stdio" } });
    assert.equal(ok.isError ?? false, false);
    const text = ok.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
    const payload = JSON.parse(text);
    assert.equal(payload.from_version, 1);
    assert.equal(payload.to_version, 2);
    assert.equal(payload.counts.added, 2);

    const unknown = await client.callTool({ name: "compare_drafts", arguments: { session_id: "nope" } });
    assert.equal(unknown.isError, true);
    assert.ok(unknown.content.filter((c) => c.type === "text").map((c) => c.text).join(" ").includes("Unknown session"));

    const bad = await client.callTool({
      name: "compare_drafts",
      arguments: { session_id: "pr-cmp-stdio", from_version: 2, to_version: 2 },
    });
    assert.equal(bad.isError, true);
    assert.ok(bad.content.filter((c) => c.type === "text").map((c) => c.text).join(" ").includes("must be different"));
  });
});

test("hardening: citation page numbers, refs and URLs inside the abstract do not inject numbers", () => {
  const tex = String.raw`\begin{document}
\begin{abstract}We reach 89.1\% accuracy \cite[p.~42]{smith2024} and see Figure~\ref{fig:7} at \url{https://example.com/12345}.\end{abstract}
\section{R}We reach 89.1\% accuracy.
\begin{table}\begin{tabular}{c}89.1\%\end{tabular}\end{table}
\end{document}`;
  const report = checkAbstractNumbers(tex);
  assert.equal(report.abstract_numbers, 1);
  assert.equal(report.in_tables, 1);
  assert.equal(report.missing_count, 0);
});

test("hardening: a tabular inside a table float counts once and comma numbers match plain numbers", () => {
  const tex = String.raw`\begin{document}
\begin{abstract}We processed 1,234 items and 5 nodes.\end{abstract}
\section{R}We processed 1234 items.
\begin{table}\begin{tabular}{lc}items & 1234 \\ nodes & 5\end{tabular}\end{table}
\end{document}`;
  const report = checkAbstractNumbers(tex);
  assert.equal(report.tables_found, 1);
  assert.equal(report.in_tables, 2);
  assert.equal(report.missing_count, 0);
});

test("hardening: more than 20 flagged numbers are capped with a note that keeps the count", () => {
  const numbers = Array.from({ length: 30 }, (_, i) => 500 + i).join(" ");
  const tex = `\\begin{document}\\begin{abstract}We measured ${numbers} points.\\end{abstract}\\section{R}Nothing here.\\end{document}`;
  const report = checkAbstractNumbers(tex);
  assert.equal(report.missing_count, 30);
  assert.equal(report.missing.length, 20);
  assert.ok(report.notes.some((n) => n.includes("10 more flagged numbers not shown")));
});

test("hardening: duplicate sentences in one draft keep distinct claim ids and both diff cleanly", () => {
  const tex1 = String.raw`\section{Intro}
Repeat sentence here \cite{smith2024}.
Repeat sentence here \cite{smith2024}.`;
  const first = loadFromTex({ tex: tex1, bib: BIB, session_id: "pr-cmp-dup" });
  assert.equal(first.summary.claims, 2);
  const after = loadOrCreateSession("pr-cmp-dup");
  const ids = after.claims.map((c) => c.id);
  assert.equal(new Set(ids).size, 2);
  loadFromTex({ tex: tex1.replace("Repeat sentence here", "Repeat sentence here"), bib: BIB, session_id: "pr-cmp-dup" });
  const result = compareDrafts(loadOrCreateSession("pr-cmp-dup"));
  assert.equal(result.counts.common, 2);
  assert.equal(result.counts.added, 0);
  assert.equal(result.counts.removed, 0);
});

test("verify fix: signs and leading-dot decimals are part of the number", () => {
  const tokens = extractNumbers("slope -0.46, p < .05, range 3-5");
  assert.deepEqual(tokens.map((t) => t.raw), ["-0.46", ".05", "3", "5"]);
  const tex = String.raw`\begin{document}\begin{abstract}The slope is -0.46 on the sample.\end{abstract}
\section{R}The slope is 0.46 on the sample.\end{document}`;
  assert.equal(checkAbstractNumbers(tex).missing_count, 1);
  const ok = tex.replace("The slope is 0.46", "The slope is -0.46");
  assert.equal(checkAbstractNumbers(ok).missing_count, 0);
});

test("verify fix: an href URL inside the abstract is not read as a number", () => {
  const tex = String.raw`\begin{document}\begin{abstract}See \href{https://example.com/12345}{the project site} for details.\end{abstract}
\section{R}Text.\end{document}`;
  const report = checkAbstractNumbers(tex);
  assert.equal(report.abstract_numbers, 0);
  assert.equal(report.missing_count, 0);
});

test("verify fix: a drafted claim that lands in the .tex pairs by sentence and ref, not added+removed", () => {
  const tex1 = String.raw`\section{Intro}
Alpha sentence one \cite{smith2024}.`;
  const first = loadFromTex({ tex: tex1, bib: BIB, session_id: "pr-cmp-drafted" });
  const sid = first.summary.session_id;
  const s = loadOrCreateSession(sid);
  s.claims.push({
    id: "c-new-1",
    sentence: "Drafted sentence alpha.",
    ref_id: "smith2024",
    status: "supported",
    draft_version: 1,
    in_tex: false,
  });
  s.evidence.push({
    claim_id: "c-new-1",
    ref_id: "smith2024",
    source_id: "test",
    passage: "drafted passage",
    url: "https://example.com/d",
    text_hash: "hash-d",
    verdict: "supported",
    checked_at: "2026-12-30T00:00:00.000Z",
    draft_version: 1,
  });
  saveSession(s);
  const tex2 = String.raw`\section{Intro}
Alpha sentence one \cite{smith2024}.
Drafted sentence alpha \cite{smith2024}.`;
  loadFromTex({ tex: tex2, bib: BIB, session_id: sid });
  const after = loadOrCreateSession(sid);
  const drafted = after.claims.find((c) => c.sentence.startsWith("Drafted"));
  assert.equal(drafted?.status, "supported");
  const diff = compareDrafts(after);
  assert.equal(diff.counts.added, 0);
  assert.equal(diff.counts.removed, 0);
  assert.equal(diff.counts.common, 2);
});

test("verify fix: a LaTeX thin space inside a number (1\\,234) reads as 1234", () => {
  const tokens = extractNumbers("we processed 1\\,234 items");
  assert.deepEqual(tokens.map((t) => t.raw), ["1,234"]);
  assert.equal(tokens[0]!.value, 1234);
  const tex = String.raw`\begin{document}\begin{abstract}We processed 1\,234 items.\end{abstract}
\section{R}We processed 1234 items.
\begin{table}\begin{tabular}{c}1234\end{tabular}\end{table}\end{document}`;
  assert.equal(checkAbstractNumbers(tex).missing_count, 0);
});
