/**
 * @notice PaperRaid planted-error benchmark: deterministic fixtures with known errors and clean controls, run through the real core functions (check_references, load_paper, number consistency, record_finding quote gate, compare_drafts) with mocked HTTP responses. Reports catch rate on planted errors and false positive rate on clean controls.
 * @author moayaan.eth
 */

import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const home = mkdtempSync(path.join(os.tmpdir(), "paperraid-benchmark-"));
process.env.PAPERRAID_HOME = home;

const { checkReferences } = await import("../dist/core/check.js");
const { loadFromTex } = await import("../dist/core/load.js");
const { checkAbstractNumbers } = await import("../dist/core/consistency.js");
const { recordFinding } = await import("../dist/core/ledger.js");
const { saveFetchedText } = await import("../dist/core/evidence.js");
const { compareDrafts, captureDraftSnapshot } = await import("../dist/core/drafts.js");
const { createSession } = await import("../dist/types/session.js");

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

let responder = () => json({}, 404);
globalThis.fetch = async (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  return responder(url);
};

const items = [];
function planted(category, id, label, error) {
  items.push({ id, category, kind: "planted", label, error: Boolean(error) });
}
function control(category, id, label, error) {
  items.push({ id, category, kind: "control", label, error: Boolean(error) });
}

// ---------------------------------------------------------------------------
// 1. reference identity (check_references against mocked Crossref and DataCite)
// ---------------------------------------------------------------------------
{
  const GOOD = "10.1000/good.1";
  const RETRACTED = "10.1000/retracted.5";
  const ZENODO = "10.5281/zenodo.21394562";
  const goodRecord = {
    message: {
      DOI: GOOD,
      title: ["Attention is all you need"],
      author: [{ family: "Vaswani", given: "Ashish" }],
      issued: { "date-parts": [[2017]] },
      "container-title": ["NeurIPS"],
      type: "proceedings-article",
    },
  };
  const retractedRecord = {
    message: {
      DOI: RETRACTED,
      title: ["Effects of something on something"],
      author: [{ family: "Doe", given: "Jane" }],
      issued: { "date-parts": [[2015]] },
      type: "journal-article",
    },
  };
  const retractionNotice = {
    message: {
      items: [
        {
          DOI: "10.1000/retract.notice.5",
          type: "retraction",
          "update-to": [{ DOI: RETRACTED, type: "retraction" }],
          issued: { "date-parts": [[2020, 5, 1]] },
        },
      ],
    },
  };
  const zenodoRecord = {
    data: {
      id: ZENODO,
      attributes: {
        doi: ZENODO,
        titles: [{ title: "Agentic Infrastructure on Blockchain: x402 and ERC-8004 Cross-Chain Architecture" }],
        creators: [{ name: "Siddiqui, MD Ayaan" }],
        publicationYear: 2026,
        publisher: "Zenodo",
        types: { resourceTypeGeneral: "Text" },
      },
    },
  };

  responder = (url) => {
    if (url.includes("api.crossref.org/works?")) {
      if (url.includes("filter=updates")) {
        if (url.includes("retracted.5")) return json(retractionNotice);
        return json({ message: { items: [] } });
      }
      return json({ message: { items: [] } });
    }
    if (url.endsWith(`api.crossref.org/works/${GOOD}`)) return json(goodRecord);
    if (url.endsWith(`api.crossref.org/works/${RETRACTED}`)) return json(retractedRecord);
    if (url.endsWith(`api.datacite.org/dois/${ZENODO}`)) return json(zenodoRecord);
    if (url.includes("api.datacite.org/dois?")) return json({ data: [] });
    return json({}, 404);
  };

  const refs = [
    // planted errors
    { id: "a1", raw: "Ghost", doi: "10.1000/ghost.999", title: "A study that does not exist", authors: ["Nobody"], year: 2021 },
    { id: "a2", raw: "Wrong title", doi: GOOD, title: "Baking sourdough at home: a practical guide", authors: ["Vaswani"], year: 2017 },
    { id: "a3", raw: "Wrong year", doi: GOOD, title: "Attention is all you need", authors: ["Vaswani"], year: 1999 },
    { id: "a4", raw: "Wrong author", doi: GOOD, title: "Attention is all you need", authors: ["Zzyzx Qwerty"], year: 2017 },
    { id: "a5", raw: "Retracted", doi: RETRACTED, title: "Effects of something on something", authors: ["Doe"], year: 2015 },
    { id: "a6", raw: "No id, no match", title: "Quantum basket weaving for beginners", authors: ["Nobody"], year: 2020 },
    { id: "a7", raw: "Datacite title differs", doi: ZENODO, title: "A totally unrelated topic in marine biology", authors: ["Siddiqui"], year: 2026 },
    { id: "a8", raw: "Datacite year differs", doi: ZENODO, title: "Agentic Infrastructure on Blockchain: x402 and ERC-8004 Cross-Chain Architecture", authors: ["Siddiqui"], year: 2020 },
    // controls
    { id: "a9", raw: "Exact match", doi: GOOD, title: "Attention is all you need", authors: ["Vaswani"], year: 2017 },
    { id: "a10", raw: "Datacite exact", doi: ZENODO, title: "Agentic Infrastructure on Blockchain: x402 and ERC-8004 Cross-Chain Architecture", authors: ["Siddiqui"], year: 2026 },
    { id: "a11", raw: "Punctuation only diff", doi: GOOD, title: "Attention Is All You Need!", authors: ["Vaswani"], year: 2017 },
  ].map((ref) => ({ ...ref, status: "unchecked" }));

  const session = createSession("bench-refs");
  session.references = refs;
  const summary = await checkReferences(session);
  const row = (id) => summary.rows.find((r) => r.id === id) ?? { status: "missing", note: "" };

  planted("reference identity", "a1", "fake DOI is reported not found", row("a1").status === "not_found");
  planted("reference identity", "a2", "wrong title is a mismatch", row("a2").status === "mismatch" && row("a2").note.includes("title differs"));
  planted("reference identity", "a3", "wrong year is a mismatch", row("a3").status === "mismatch" && row("a3").note.includes("year differs"));
  planted("reference identity", "a4", "wrong author is a mismatch", row("a4").status === "mismatch" && row("a4").note.includes("authors differ"));
  planted("reference identity", "a5", "retracted DOI is flagged retracted", row("a5").status === "retracted");
  planted("reference identity", "a6", "title with no DOI and no index match is not found", row("a6").status === "not_found");
  planted("reference identity", "a7", "DataCite title differs is a mismatch", row("a7").status === "mismatch" && row("a7").note.includes("title differs"));
  planted("reference identity", "a8", "DataCite year differs is a mismatch", row("a8").status === "mismatch" && row("a8").note.includes("year differs"));
  control("reference identity", "a9", "exact Crossref match stays found", !(row("a9").status === "found" && !row("a9").note.includes("differs")));
  control("reference identity", "a10", "exact DataCite match stays found", !(row("a10").status === "found" && row("a10").agency === "datacite"));
  control("reference identity", "a11", "case and punctuation change stays found", !(row("a11").status === "found" && !row("a11").note.includes("differs")));
}

// ---------------------------------------------------------------------------
// 2. citation vs reference list (load_paper, no network)
// ---------------------------------------------------------------------------
{
  const bibPlanted = `
@inproceedings{vaswani2017,
  title = {Attention is all you need},
  author = {Vaswani, Ashish},
  year = {2017},
  doi = {10.1000/good.1}
}
@article{unused2021,
  title = {A listed entry that is never cited},
  author = {Smith, Jane},
  year = {2021},
  doi = {10.1000/unused.2021}
}
@misc{nodoi2021,
  title = {A cited entry with no identifier at all},
  author = {Jones, Sam},
  year = {2021}
}
`;
  const texPlanted = `
\\documentclass{article}
\\begin{document}
\\begin{abstract}
Transformers changed sequence modelling \\cite{vaswani2017}.
\\end{abstract}
\\section{Introduction}
Transformers changed sequence modelling \\cite{vaswani2017}.
A ghost claim cites an entry that the list does not hold \\cite{ghost2025}.
Another claim cites an entry with no DOI \\cite{nodoi2021}.
\\end{document}
`;
  const res = loadFromTex({ tex: texPlanted, bib: bibPlanted, session_id: "bench-cites-1" });
  const s = res.summary;
  planted("citation list", "b1", "cite key missing from reference list is reported", s.cited_not_listed.includes("ghost2025"));
  planted("citation list", "b2", "listed entry never cited is reported", s.listed_not_cited.includes("unused2021"));
  planted("citation list", "b3", "reference without identifier is counted", s.references_without_identifier >= 1);

  const bibClean = `
@inproceedings{vaswani2017,
  title = {Attention is all you need},
  author = {Vaswani, Ashish},
  year = {2017},
  doi = {10.1000/good.1}
}
`;
  const texClean = `
\\documentclass{article}
\\begin{document}
\\begin{abstract}
Transformers changed sequence modelling \\cite{vaswani2017}.
\\end{abstract}
\\section{Introduction}
Transformers changed sequence modelling \\cite{vaswani2017}.
\\end{document}
`;
  const clean = loadFromTex({ tex: texClean, bib: bibClean, session_id: "bench-cites-2" }).summary;
  control(
    "citation list",
    "b4",
    "clean paper raises no citation list flag",
    clean.cited_not_listed.length > 0 || clean.listed_not_cited.length > 0 || clean.references_without_identifier > 0,
  );
}

// ---------------------------------------------------------------------------
// 3. abstract number consistency
// ---------------------------------------------------------------------------
{
  const missing = (tex) => checkAbstractNumbers(tex).missing.map((m) => m.number);

  const p10 = `\\begin{abstract}
Our method reaches 94.2\\% accuracy on the benchmark.
\\end{abstract}
\\section{Results}
The baseline reaches 91.1\\% accuracy on the benchmark.`;
  planted("number consistency", "c1", "abstract number absent from body is flagged", missing(p10).includes("94.2"));

  const p11 = `\\begin{abstract}
We observe a 38.5 point gap between the two settings.
\\end{abstract}
\\section{Results}
The measured gap was 83.5 points between the two settings.`;
  planted("number consistency", "c2", "digit transposition against the body is flagged", missing(p11).includes("38.5"));

  const c3 = `\\begin{abstract}
Our method reaches 92.4\\% accuracy over 12 runs.
\\end{abstract}
\\section{Results}
Our method reaches 92.41\\% accuracy over 12 runs.`;
  control("number consistency", "c3", "rounding (92.4 vs 92.41) is not flagged", missing(c3).length > 0);

  const c4 = `\\begin{abstract}
We report a 7.5 point gain over the baseline.
\\end{abstract}
\\section{Results}
We compare the two settings in Table 1.
\\begin{table}
\\begin{tabular}{lc}
Gain & 7.5 \\\\
\\end{tabular}
\\end{table}`;
  const rep = checkAbstractNumbers(c4);
  control("number consistency", "c4", "abstract number found only in a table is not flagged", rep.missing_count > 0 || rep.in_tables < 1);
}

// ---------------------------------------------------------------------------
// 4. quote gate (record_finding over fetched text)
// ---------------------------------------------------------------------------
{
  const TEXT =
    "Autonomous agents can settle small payments on chain.\nWe show that the settlement layer removes the need for a trusted intermediary in the loop.";
  const hash = await saveFetchedText(TEXT);

  async function sessionWithEvidence(id, textHash) {
    const s = createSession(id, "Quote gate");
    s.drafts.push({ version: 1, created: new Date().toISOString(), source: "human" });
    s.references.push({ id: "r1", raw: "Ref", title: "Test", doi: "10.1000/q.1", status: "found" });
    s.claims.push({
      id: "c1",
      sentence: "Autonomous agents can settle small payments on chain.",
      ref_id: "r1",
      status: "unchecked",
      draft_version: 1,
      in_tex: false,
    });
    if (textHash) {
      s.evidence.push({
        claim_id: "c1",
        ref_id: "r1",
        source_id: "openalex",
        passage: "Autonomous agents can settle small payments on chain.",
        url: "https://example.org/paper.pdf",
        text_hash: textHash,
        verdict: "not_verified",
        checked_at: new Date().toISOString(),
        draft_version: 1,
      });
    }
    return s;
  }

  const rejects = async (fn) => {
    try {
      await fn();
      return false;
    } catch {
      return true;
    }
  };

  const s1 = await sessionWithEvidence("bench-quote-1", hash);
  planted(
    "quote gate",
    "d1",
    "fabricated quote is rejected",
    await rejects(() => recordFinding(s1, { claim_id: "c1", verdict: "supported", quote: "The moon is made of green cheese." })),
  );

  const s2 = await sessionWithEvidence("bench-quote-2", null);
  planted(
    "quote gate",
    "d2",
    "verdict without any fetched text is rejected",
    await rejects(() => recordFinding(s2, { claim_id: "c1", verdict: "supported", quote: "Autonomous agents can settle small payments on chain." })),
  );

  const s3 = await sessionWithEvidence("bench-quote-3", hash);
  let accepted = false;
  try {
    const r = await recordFinding(s3, { claim_id: "c1", verdict: "supported", quote: "Autonomous agents can settle small payments on chain." });
    accepted = r.verdict === "supported" && r.evidence?.verdict === "supported";
  } catch {
    accepted = false;
  }
  control("quote gate", "d3", "verbatim quote is accepted", !accepted);

  const s4 = await sessionWithEvidence("bench-quote-4", hash);
  let acceptedAcrossBreak = false;
  try {
    const r = await recordFinding(s4, {
      claim_id: "c1",
      verdict: "supported",
      quote: "small payments on chain. We show that the settlement layer",
    });
    acceptedAcrossBreak = r.verdict === "supported";
  } catch {
    acceptedAcrossBreak = false;
  }
  control("quote gate", "d4", "quote across a line break is accepted", !acceptedAcrossBreak);
}

// ---------------------------------------------------------------------------
// 5. draft comparison buckets (compare_drafts)
// ---------------------------------------------------------------------------
{
  const s = createSession("bench-drafts", "Drafts");
  s.references.push({ id: "r1", raw: "Ref", title: "Test", doi: "10.1000/d.1", status: "found" });
  const v1 = [
    { id: "c1", sentence: "Claim one was supported in draft one.", ref_id: "r1", status: "supported", draft_version: 1, in_tex: true },
    { id: "c2", sentence: "Claim two was unsupported in draft one.", ref_id: "r1", status: "unsupported", draft_version: 1, in_tex: true },
    { id: "c3", sentence: "Claim four is stable across drafts.", ref_id: "r1", status: "supported", draft_version: 1, in_tex: true },
  ];
  s.drafts.push({ version: 1, created: new Date().toISOString(), source: "human" });
  s.claims = v1.map((c) => ({ ...c }));
  captureDraftSnapshot(s);

  s.drafts.push({ version: 2, created: new Date().toISOString(), source: "human" });
  s.claims = [
    { id: "c1", sentence: "Claim one was supported in draft one.", ref_id: "r1", status: "not_verified", draft_version: 2, in_tex: true },
    { id: "c2", sentence: "Claim two was unsupported in draft one.", ref_id: "r1", status: "supported", draft_version: 2, in_tex: true },
    { id: "c3", sentence: "Claim four is stable across drafts.", ref_id: "r1", status: "supported", draft_version: 2, in_tex: true },
    { id: "c4", sentence: "Claim three was added broken in draft two.", ref_id: "r1", status: "unsupported", draft_version: 2, in_tex: true },
  ];

  const cmp = compareDrafts(s, { fromVersion: 1, toVersion: 2 });
  const brokenIds = cmp.newly_broken.map((c) => c.claim_id);
  const fixedIds = cmp.fixed.map((c) => c.claim_id);
  const openIds = cmp.still_open.map((c) => c.claim_id);
  planted("draft diff", "e1", "supported claim that degraded is newly broken", brokenIds.includes("c1"));
  planted("draft diff", "e2", "added unsupported claim is newly broken", brokenIds.includes("c4"));
  control("draft diff", "e3", "unsupported claim fixed to supported is not newly broken", brokenIds.includes("c2") || !fixedIds.includes("c2"));
  control("draft diff", "e4", "unchanged supported claim is in no change list", brokenIds.includes("c3") || fixedIds.includes("c3") || openIds.includes("c3"));
}

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
const categories = [...new Set(items.map((item) => item.category))];
const pct = (n, d) => (d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`);
const pad = (s, n) => String(s).padEnd(n);

console.log("");
console.log(`${pad("Category", 22)} ${pad("Planted", 8)} ${pad("Caught", 7)} ${pad("Catch", 7)} ${pad("Controls", 9)} ${pad("Flagged", 8)} ${pad("FP rate", 7)}`);
console.log("-".repeat(78));
let plantedTotal = 0;
let caughtTotal = 0;
let controlTotal = 0;
let flaggedTotal = 0;
for (const category of categories) {
  const p = items.filter((i) => i.category === category && i.kind === "planted");
  const c = items.filter((i) => i.category === category && i.kind === "control");
  const caught = p.filter((i) => i.error).length;
  const flagged = c.filter((i) => i.error).length;
  plantedTotal += p.length;
  caughtTotal += caught;
  controlTotal += c.length;
  flaggedTotal += flagged;
  console.log(
    `${pad(category, 22)} ${pad(p.length, 8)} ${pad(caught, 7)} ${pad(pct(caught, p.length), 7)} ${pad(c.length, 9)} ${pad(flagged, 8)} ${pad(pct(flagged, c.length), 7)}`,
  );
}
console.log("-".repeat(78));
console.log(
  `${pad("TOTAL", 22)} ${pad(plantedTotal, 8)} ${pad(caughtTotal, 7)} ${pad(pct(caughtTotal, plantedTotal), 7)} ${pad(controlTotal, 9)} ${pad(flaggedTotal, 8)} ${pad(pct(flaggedTotal, controlTotal), 7)}`,
);
console.log("");

const missed = items.filter((i) => i.kind === "planted" && !i.error);
const falsePositives = items.filter((i) => i.kind === "control" && i.error);
if (missed.length > 0) {
  console.log("MISSED PLANTED ERRORS:");
  for (const m of missed) console.log(`  ${m.id} [${m.category}] ${m.label}`);
}
if (falsePositives.length > 0) {
  console.log("FLAGGED CLEAN CONTROLS:");
  for (const f of falsePositives) console.log(`  ${f.id} [${f.category}] ${f.label}`);
}

console.log(
  JSON.stringify({
    planted: plantedTotal,
    caught: caughtTotal,
    catch_rate: plantedTotal === 0 ? null : Number((caughtTotal / plantedTotal).toFixed(3)),
    controls: controlTotal,
    flagged_controls: flaggedTotal,
    false_positive_rate: controlTotal === 0 ? null : Number((flaggedTotal / controlTotal).toFixed(3)),
  }),
);

process.exit(missed.length > 0 || falsePositives.length > 0 ? 1 : 0);
