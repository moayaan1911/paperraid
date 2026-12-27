/**
 * @notice Tests for the LaTeX and BibTeX parsers and the load_paper core.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-test-"));

const { parseTex, stripComments, findCitations } = await import("../core/latex.js");
const { parseBib } = await import("../core/bib.js");
const { loadFromTex, parseThebibliography } = await import("../core/load.js");

const TEX = String.raw`\documentclass{article}
% a comment with \cite{commented_out} should vanish
\begin{document}
\section{Introduction}
Agents need identity \citep{smith2024, jones2023}. A single cite claim \cite{missing2020}.
\section{Method}
We build on prior work \cite[see][p. 3]{smith2024}. % \cite{hidden2021}
Old work \citet{old1999} matters here.
\end{document}
`;

const BIB = `@article{smith2024,
  title = {Agent Identity on Chain},
  author = {Smith, Jane and Doe, John},
  year = {2024},
  journal = {Journal of Agents},
  doi = {10.1000/xyz123}
}

@misc{jones2023,
  title = {A Blog Post on x402},
  author = {Jones, Ada},
  year = 2023,
  url = {https://example.com/x402}
}

@book{old1999,
  title = {Old Book Without Identifier},
  author = {Old, Alan},
  year = {1999}
}

@article{unused2022,
  title = {Never Cited But Listed},
  author = {Unused, Uma},
  year = {2022},
  doi = {10.1000/unused}
}
`;

test("stripComments removes comments but keeps escaped percent", () => {
  const out = stripComments("keep 100\\% of this % drop this\nnext line");
  assert.equal((out.split("\n")[0] ?? "").trim(), "keep 100\\% of this");
  assert.doesNotMatch(out, /drop this/);
  assert.match(out, /next line/);
});

test("parseTex finds sections and every cite command, ignores commented cites", () => {
  const parsed = parseTex(TEX);
  assert.deepEqual(parsed.sections.map((s) => s.name), ["Introduction", "Method"]);
  const keys = parsed.citations.map((c) => c.ref_id);
  assert.deepEqual(keys, ["smith2024", "jones2023", "missing2020", "smith2024", "old1999"]);
  assert.equal(parsed.citations[0]!.section, "Introduction");
  assert.equal(parsed.citations[3]!.section, "Method");
  assert.equal(parsed.nocite_all, false);
  assert.equal(findCitations(parsed.body).length, 4);
});

test("parseBib reads fields, identifiers and flags entries without any identifier", () => {
  const refs = parseBib(BIB);
  assert.equal(refs.length, 4);
  const smith = refs.find((r) => r.id === "smith2024")!;
  assert.equal(smith.title, "Agent Identity on Chain");
  assert.deepEqual(smith.authors, ["Smith, Jane", "Doe, John"]);
  assert.equal(smith.year, 2024);
  assert.equal(smith.doi, "10.1000/xyz123");
  const jones = refs.find((r) => r.id === "jones2023")!;
  assert.equal(jones.url, "https://example.com/x402");
  assert.equal(jones.year, 2023);
  const old = refs.find((r) => r.id === "old1999")!;
  assert.equal(old.doi, undefined);
  assert.equal(old.note, "no DOI, URL or arXiv id in the entry");
});

test("loadFromTex builds claims, saves draft 1 and reports both mismatch directions", () => {
  const result = loadFromTex({ tex: TEX, bib: BIB, title: "Fixture paper" });
  const s = result.summary;
  assert.equal(s.draft_version, 1);
  assert.equal(s.sections, 2);
  assert.equal(s.references, 4);
  assert.equal(s.in_text_citations, 5);
  assert.equal(s.claims, 5);
  assert.deepEqual(s.cited_not_listed, ["missing2020"]);
  assert.deepEqual(s.listed_not_cited, ["unused2022"]);
  assert.equal(s.references_without_identifier, 1);
  assert.equal(result.session.drafts.length, 1);
  assert.match(result.session.drafts[0]!.hash ?? "", /^[0-9a-f]{64}$/);

  const second = loadFromTex({ tex: TEX, bib: BIB, session_id: s.session_id });
  assert.equal(second.summary.draft_version, 2);
});

test("parseThebibliography reads bibitem keys when no .bib is given", () => {
  const bibitems = String.raw`\begin{thebibliography}{9}
\bibitem{a2020} Alpha A. First work. 2020. doi:10.1000/aaa
\bibitem{b2021} Beta B. Second work. https://example.com/b
\end{thebibliography}`;
  const refs = parseThebibliography(bibitems);
  assert.deepEqual(refs.map((r) => r.id), ["a2020", "b2021"]);
  assert.equal(refs[0]!.doi, "10.1000/aaa");
  assert.equal(refs[1]!.url, "https://example.com/b");
});

test("nocite all suppresses the listed-not-cited list", () => {
  const tex = TEX.replace("\\begin{document}", "\\nocite{*}\n\\begin{document}");
  const result = loadFromTex({ tex, bib: BIB });
  assert.deepEqual(result.summary.listed_not_cited, []);
});
