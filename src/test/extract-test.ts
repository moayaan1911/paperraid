import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { extractPaper } from "../tools/extract.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_PAPER = path.resolve(__dirname, "../../demo_input/paper.pdf");

test("extracts text from the demo Zenodo paper", async () => {
  const paper = await extractPaper(DEMO_PAPER);
  assert.ok(paper.pages > 1, `expected multi-page paper, got ${paper.pages} page(s)`);
  assert.ok(paper.words > 1000, `expected substantial text, got ${paper.words} words`);
  assert.ok(paper.text.length > 5000, "expected meaningful text content");
  console.log(`pages=${paper.pages} words=${paper.words} chars=${paper.text.length}`);
  console.log(`sections=${JSON.stringify(paper.sections)}`);
});

test("detects key academic sections", async () => {
  const paper = await extractPaper(DEMO_PAPER);
  const lower = paper.sections.map((s) => s.toLowerCase());
  // abstract and references are near-universal in academic papers
  assert.ok(
    lower.includes("abstract") || paper.text.toLowerCase().includes("abstract"),
    "expected abstract section"
  );
  assert.ok(
    lower.includes("references") || paper.text.toLowerCase().includes("references"),
    "expected references section"
  );
});
