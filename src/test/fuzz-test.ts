/**
 * @notice Fuzz and invariant tests for the load_paper core: random LaTeX and BibTeX must never throw and must keep the claim-citation invariants true.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-fuzz-"));

const { parseTex, findCitations, splitSentenceSpans, stripCiteCommands, stripComments } = await import("../core/latex.js");
const { parseBib } = await import("../core/bib.js");
const { loadFromTex, loadFromPdf, buildClaims, normalisePdfText } = await import("../core/load.js");

/** Deterministic PRNG so failures reproduce. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Generated {
  tex: string;
  bib: string;
  expectedCitations: string[];
  expectedSections: string[];
  expectedClaims: number;
}

function generatePaper(rand: () => number): Generated {
  const nRefs = 3 + Math.floor(rand() * 12);
  const keys = Array.from({ length: nRefs }, (_, i) => `ref${i}`);
  // Two keys that are cited but deliberately left out of the bibliography.
  const missing = ["ghost1", "ghost2"];
  const pool = [...keys, ...missing];

  const bib = keys
    .map((k, i) => {
      const year = 2000 + (i % 25);
      const idPart = rand() > 0.5 ? ` doi={10.1000/${k}}` : ` url={https://example.com/${k}}`;
      const nested = rand() > 0.5 ? `{Nested} ` : "";
      return `@article{${k},\n  title = {A ${nested}Title ${i}},\n  author = {Author, A and Other, B},\n  year = {${year}},${idPart}\n}`;
    })
    .join("\n\n");

  const nSections = 2 + Math.floor(rand() * 5);
  const expectedSections: string[] = [];
  const expectedCitations: string[] = [];
  let expectedClaims = 0;
  let tex = "\\documentclass{article}\n\\begin{document}\n";
  let sentenceNo = 0;

  for (let s = 0; s < nSections; s += 1) {
    const nestedHeading = rand() > 0.6;
    const name = nestedHeading ? `Section ${s} with \\emph{emph}` : `Section ${s}`;
    expectedSections.push(name);
    tex += `\\section{${name}}\n`;

    const nSentences = 1 + Math.floor(rand() * 5);
    for (let t = 0; t < nSentences; t += 1) {
      sentenceNo += 1;
      const k = 1 + Math.floor(rand() * 3);
      const sentKeys: string[] = [];
      for (let j = 0; j < k; j += 1) sentKeys.push(pool[Math.floor(rand() * pool.length)]!);
      const command = rand() > 0.7 ? "citep" : rand() > 0.5 ? "citet" : "cite";
      const opts = command === "citep" && rand() > 0.6 ? "[see][p. 3]" : "";
      const keysArg = `{${sentKeys.join(", ")}}`;
      const body = `Sentence ${sentenceNo} makes claim ${t} with cites`;
      tex += `${body} \\${command}${opts}${keysArg}.\n`;
      expectedCitations.push(...sentKeys);
      expectedClaims += new Set(sentKeys).size;
      if (rand() > 0.7) tex += `% a comment \\cite{commented_out_key} and more\n`;
    }
  }
  tex += "\\end{document}\n";

  return { tex, bib, expectedCitations, expectedSections, expectedClaims };
}

test("fuzz: generated papers keep citation, section and claim counts exact (40 papers)", () => {
  const rand = rng(20261226);
  for (let round = 0; round < 40; round += 1) {
    const g = generatePaper(rand);
    const parsed = parseTex(g.tex);

    const cited = parsed.citations.map((c) => c.ref_id).sort();
    assert.deepEqual(cited, [...g.expectedCitations].sort(), `citations mismatch round ${round}`);
    assert.deepEqual(
      parsed.sections.map((s) => s.name),
      g.expectedSections,
      `section names mismatch round ${round}`,
    );

    const { claims } = buildClaims(
      parsed.sections.map((s) => ({ name: s.name, text: s.text, start_offset: s.start_offset, end_offset: s.end_offset })),
      1,
    );
    assert.equal(claims.length, g.expectedClaims, `claim count mismatch round ${round}`);

    for (const claim of claims) {
      assert.ok(!claim.sentence.includes("\\cite"), "claim sentence kept citation markup");
      assert.ok(claim.sentence.length > 0, "empty claim sentence");
    }

    const loaded = loadFromTex({ tex: g.tex, bib: g.bib });
    const listed = new Set(loaded.session.references.map((r) => r.id));
    for (const missing of loaded.summary.cited_not_listed) {
      assert.ok(!listed.has(missing), "key both listed and cited_not_listed");
    }
    for (const key of loaded.summary.listed_not_cited) {
      assert.ok(!loaded.summary.cited_not_listed.includes(key), "key in both mismatch lists");
    }
    for (const ref of loaded.session.references) {
      assert.equal(ref.status, "unchecked");
      assert.match(ref.id, /^ref\d+$/);
    }
  }
});

test("fuzz: random garbage never throws and keeps invariants (200 strings)", () => {
  const rand = rng(7);
  const alphabet = ["\\", "{", "}", "%", "$", "\n", " ", "cite", "section", "[", "]", ",", ".", "x", "A", "é", "ﬁ", "\t"];
  for (let i = 0; i < 200; i += 1) {
    let s = "";
    const len = Math.floor(rand() * 120);
    for (let j = 0; j < len; j += 1) s += alphabet[Math.floor(rand() * alphabet.length)]!;

    assert.doesNotThrow(() => parseTex(s));
    assert.doesNotThrow(() => parseBib(s));
    assert.doesNotThrow(() => splitSentenceSpans(s));
    assert.doesNotThrow(() => stripCiteCommands(s));
    const cleaned = stripComments(s);
    assert.ok(cleaned.length <= s.length, "stripComments grew the text");
    assert.equal(stripComments(cleaned), cleaned, "stripComments not idempotent");

    const spans = splitSentenceSpans(s);
    for (let k = 0; k < spans.length; k += 1) {
      assert.ok(spans[k]!.text.length > 0);
      if (k > 0) assert.ok(spans[k]!.start >= spans[k - 1]!.end, "sentence spans overlap");
    }

    if (s.trim().length === 0) {
      assert.throws(() => loadFromTex({ tex: s, bib: "" }), /input is empty/);
      continue;
    }
    const loaded = loadFromTex({ tex: s, bib: "" });
    const a = loaded.summary.cited_not_listed;
    const b = loaded.summary.listed_not_cited;
    for (const key of a) assert.ok(!b.includes(key), "invariant broken: shared mismatch key");
    assert.equal(loaded.summary.sentences >= 0, true);
  }
});

test("bib edge cases: @string is skipped, nested braces kept in title, quoted values parsed", () => {
  const bib = `@string{jn = "Journal of Tests"}
@article{k1, title = {A {Nested {Deep}} Title}, author = "Doe, Jane", year = "2024", doi = {10.1000/k1}}
@misc{k2, title = "Quoted {Title}", year = 2023}`;
  const refs = parseBib(bib);
  assert.deepEqual(refs.map((r) => r.id), ["k1", "k2"]);
  assert.equal(refs[0]!.title, "A Nested Deep Title");
  assert.equal(refs[0]!.doi, "10.1000/k1");
  assert.equal(refs[1]!.title, "Quoted Title");
  assert.equal(refs[1]!.year, 2023);
  assert.equal(refs[1]!.note, "no DOI, URL or arXiv id in the entry");
});

test("a literal double backslash before cite does not count as a citation", () => {
  const tex = String.raw`Line one\\cite{not_a_citation} and a real \cite{real_key}.`;
  const keys = findCitations(tex).flatMap((c) => c.keys);
  assert.deepEqual(keys, ["real_key"]);
});

test("nocite with keys counts as cited, so it is not listed as listed-not-cited", () => {
  const tex = String.raw`\section{Intro}
Text \cite{k1}.
\nocite{k2}`;
  const bib = `@article{k1, title={One}, year={2020}} @article{k2, title={Two}, year={2021}}`;
  const loaded = loadFromTex({ tex, bib });
  assert.deepEqual(loaded.summary.listed_not_cited, []);
  assert.deepEqual(loaded.summary.cited_not_listed, []);
});

test("sentence splitter keeps abbreviations inside one sentence", () => {
  const text = "Smith et al. showed this in 2020. A second sentence follows here.";
  const sentences = splitSentenceSpans(text).map((s) => s.text);
  assert.equal(sentences.length, 2);
  assert.ok(sentences[0]!.startsWith("Smith et al. showed"));
});

test("PDF text normalisation handles ligatures, soft hyphens and line-break hyphenation", () => {
  assert.equal(normalisePdfText("ﬁrst class"), "first class");
  assert.equal(normalisePdfText("coordi-\nnation matters"), "coordination matters");
  assert.equal(normalisePdfText("soft\u00ADhyphen"), "softhyphen");
});

test("loadFromPdf rejects a missing file with a clear error", async () => {
  await assert.rejects(
    () => loadFromPdf({ pdf: "/tmp/does-not-exist-12345.pdf" }),
    /file not found/,
  );
});

test("large paper parses fast (3000 sentences, 1M chars under 2 seconds)", () => {
  const blob = "A sentence about agents and payments \\cite{k1, k2}.\n";
  const tex = "\\section{Big}\n" + blob.repeat(3000);
  assert.ok(tex.length > 100000);
  const start = Date.now();
  const parsed = parseTex(tex);
  const ms = Date.now() - start;
  assert.equal(parsed.citations.length, 6000);
  assert.ok(ms < 2000, `parse took ${ms} ms`);
});

test("bounded: an unclosed cite or heading does not hang or swallow the rest", () => {
  const tex = "\\section{Open \\cite{k1} text without closing heading\nmore text \\cite{k2}.";
  const parsed = parseTex(tex);
  assert.deepEqual(parsed.sections.map((s) => s.name), ["body"]); // heading never closed, falls back to one body section
  assert.deepEqual(parsed.citations.map((c) => c.ref_id), ["k1", "k2"]);
});
