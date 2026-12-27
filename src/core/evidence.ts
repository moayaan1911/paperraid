/**
 * @notice Evidence helpers for PaperRaid: text cleanup, deterministic passage matching, hashing, fetched-text storage and the passage ladder that walks OpenAlex, Unpaywall, arXiv, PMC and Semantic Scholar to find the full text behind a reference.
 * @author moayaan.eth
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import type { Reference } from "../types/session.js";
import { paperraidHome } from "../util/cache.js";
import { openalexWork } from "../sources/openalex.js";
import { unpaywallLookup } from "../sources/unpaywall.js";
import { arxivHtml, arxivIdOf, arxivPdf } from "../sources/arxiv.js";
import { pmcFullTextXml, pmcIdOf } from "../sources/pmc.js";
import { semanticOpenPdf, semanticSnippets } from "../sources/semantic.js";
import { normaliseDoi } from "./check.js";

const LIGATURES: Record<string, string> = {
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st",
};

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have", "in", "is", "it",
  "its", "of", "on", "or", "that", "the", "their", "this", "to", "was", "were", "which", "with",
  "we", "our", "can", "not", "but", "than", "then", "these", "those", "such", "also", "may", "more",
]);

/**
 * Fold ligatures, soft hyphens, non breaking spaces and hyphen line breaks, then collapse whitespace.
 *
 * @param value Raw text from a source document.
 * @returns Single-spaced text that keeps the original wording.
 */
export function normaliseText(value: string): string {
  let out = value;
  for (const [ligature, replacement] of Object.entries(LIGATURES)) out = out.split(ligature).join(replacement);
  return out
    .replace(/\u00a0/g, " ")
    .replace(/\u00ad/g, "")
    .replace(/-\s*\n\s*/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Decode the small set of HTML entities that appear in scholarly pages.
 *
 * @param value Text that may carry entities.
 * @returns Decoded text.
 */
function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)));
}

/**
 * Convert an HTML page into readable plain text.
 *
 * @param html Raw HTML.
 * @returns Plain text with scripts, styles and tags removed.
 */
export function htmlToText(html: string): string {
  const withoutBlocks = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const spaced = withoutBlocks.replace(/<\/(p|div|section|h[1-6]|li|tr|br)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ");
  return normaliseText(decodeEntities(spaced));
}

/**
 * Convert a PMC full text XML document into readable plain text, keeping the article body when present.
 *
 * @param xml Raw XML.
 * @returns Plain text.
 */
export function xmlToText(xml: string): string {
  const body = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(xml);
  const source = body ? body[1] : xml;
  const withoutBlocks = source
    .replace(/<(ref-list|back|fn-group|table-wrap-foot)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<title[^>]*>([\s\S]*?)<\/title>/gi, "\n$1\n");
  const spaced = withoutBlocks.replace(/<\/p>|<\/sec>|<p[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ");
  return normaliseText(decodeEntities(spaced));
}

/**
 * sha256 of a document text, used as the proof that a passage came from one fetched copy.
 *
 * @param text Normalised document text.
 * @returns Hex digest.
 */
export function textHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * Directory that stores fetched document texts, named by their hash.
 */
export function textsDir(): string {
  return path.join(paperraidHome(), "texts");
}

/**
 * Store a fetched document text so a quote can be re-verified later.
 *
 * @param text Normalised document text.
 * @returns The sha256 hash of the stored text.
 */
export async function saveFetchedText(text: string): Promise<string> {
  const hash = textHash(text);
  await mkdir(textsDir(), { recursive: true });
  await writeFile(path.join(textsDir(), `${hash}.txt`), text, "utf8");
  return hash;
}

/**
 * Read a previously fetched document text by hash.
 *
 * @param hash sha256 hash recorded on an evidence row.
 * @returns The text, or null when the file is missing.
 */
export async function readFetchedText(hash: string): Promise<string | null> {
  try {
    return await readFile(path.join(textsDir(), `${hash}.txt`), "utf8");
  } catch {
    return null;
  }
}

/**
 * Split plain document text into sentences with their offsets.
 *
 * @param text Normalised document text.
 * @returns Sentences, each with its start and end offset in the text.
 */
export function splitTextSentences(text: string): Array<{ text: string; start: number; end: number }> {
  const out: Array<{ text: string; start: number; end: number }> = [];
  const pattern = /[^.!?\n]+[.!?]*\s*/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const raw = match[0];
    const start = match.index;
    const trimmed = raw.trim();
    if (trimmed.length < 20) continue;
    out.push({ text: trimmed, start, end: start + raw.length });
  }
  return out;
}

function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

/**
 * Dice coefficient over the content words of a claim sentence and a document sentence.
 *
 * @param claimTokens Unique content words of the claim.
 * @param sentence Document sentence.
 * @returns Score between 0 and 1.
 */
export function overlapScore(claimTokens: string[], sentence: string): number {
  const sentenceTokens = new Set(tokens(sentence));
  if (claimTokens.length === 0 || sentenceTokens.size === 0) return 0;
  let hits = 0;
  for (const token of new Set(claimTokens)) {
    if (sentenceTokens.has(token)) hits += 1;
  }
  return (2 * hits) / (new Set(claimTokens).size + sentenceTokens.size);
}

/**
 * Passage candidate for a claim.
 */
export interface PassageCandidate {
  passage: string;
  score: number;
  offset: number;
}

/**
 * Rank the sentences of a fetched document by how close they are to a claim sentence.
 *
 * @param claimSentence Sentence from the draft.
 * @param docText Normalised document text.
 * @param limit Maximum number of candidates.
 * @returns Candidates sorted by score, then by position. Empty when nothing scores above zero.
 */
export function extractPassages(claimSentence: string, docText: string, limit = 3): PassageCandidate[] {
  const claimTokens = tokens(claimSentence);
  if (claimTokens.length === 0) return [];
  // PDF extraction leaves a line break inside a sentence, so flow the text before splitting
  const flowed = docText.replace(/\n+/g, " ").replace(/ {2,}/g, " ");
  const scored = splitTextSentences(flowed)
    .map((sentence) => ({ passage: sentence.text, score: overlapScore(claimTokens, sentence.text), offset: sentence.start }))
    .filter((candidate) => candidate.score > 0.12);
  scored.sort((a, b) => b.score - a.score || a.offset - b.offset);
  return scored.slice(0, limit);
}

/**
 * Check that a quote really appears in a fetched document text.
 *
 * Typographic punctuation is folded on both sides before the comparison, so a quote typed with straight
 * quotes still matches a source that prints curly ones, and an en dash matches a hyphen.
 *
 * @param quote Quote given by the host agent.
 * @param docText Normalised document text.
 * @returns True when the normalised quote is a substring of the normalised text.
 */
export function quoteIsInText(quote: string, docText: string): boolean {
  const fold = (value: string) =>
    normaliseText(value)
      .replace(/[\u2018\u2019\u201a\u201b\u2032]/g, "'")
      .replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"')
      .replace(/[\u2010-\u2015\u2212]/g, "-")
      .replace(/\u2026/g, "...")
      .replace(/\s+/g, " ")
      .toLowerCase();
  const needle = fold(quote);
  if (needle.length === 0) return false;
  return fold(docText).includes(needle);
}

/**
 * Document text together with where it came from.
 */
export interface FetchedDocument {
  source_id: string;
  url: string;
  text: string;
}

/**
 * Why a document could not be fetched.
 */
export interface FetchMiss {
  reason: string;
  tried: string[];
}

async function pdfBytesToText(bytes: Uint8Array): Promise<string> {
  const parser = new PDFParse({ data: Buffer.from(bytes) });
  try {
    const extracted = await parser.getText();
    return normaliseText(extracted.text ?? "");
  } finally {
    await parser.destroy();
  }
}

const MAX_PDF_BYTES = 40 * 1024 * 1024;

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

async function downloadPdf(url: string): Promise<string | null> {
  if (!isHttpUrl(url)) return null;
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "paperraid/1.0.0 (https://github.com/moayaan1911/paperraid; mailto:moayaan.eth@gmail.com)" },
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) return null;
    const type = response.headers.get("content-type") ?? "";
    if (/text\/html|application\/xhtml/i.test(type)) return null;

    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_PDF_BYTES) return null;

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_PDF_BYTES) return null;
    // Sniff the header instead of trusting content-type: some repositories serve a PDF as text/plain
    const head = Buffer.from(bytes.subarray(0, 5)).toString("latin1");
    if (!head.startsWith("%PDF-")) return null;

    const text = await pdfBytesToText(bytes);
    return text.length >= 200 ? text : null;
  } catch {
    return null;
  }
}

/**
 * Options needed to look up the full text behind a reference.
 */
export interface LadderOptions {
  ref: Pick<Reference, "id" | "doi" | "resolved_doi" | "eprint" | "url" | "title">;
  claimSentence: string;
  email?: string | null;
}

/**
 * Walk the passage ladder for one reference: OpenAlex OA PDF, Unpaywall, arXiv HTML then PDF, PMC XML, Semantic Scholar snippet.
 *
 * @param options Reference, claim sentence and optional contact email.
 * @returns The first document that could be fetched, or a reason plus the rungs that were tried.
 */
export async function fetchDocument(options: LadderOptions): Promise<FetchedDocument | FetchMiss> {
  const { ref, claimSentence, email } = options;
  const tried: string[] = [];
  // A bib entry may carry a full DOI URL, so normalise it before it goes into an API path
  const doi = normaliseDoi(ref.doi) ?? normaliseDoi(ref.resolved_doi);

  let openalexPdfs: string[] = [];
  let pmcid = pmcIdOf(ref.url);
  let arxivId = arxivIdOf(ref.eprint, doi, ref.url);

  if (doi) {
    tried.push("openalex");
    try {
      const work = await openalexWork(doi);
      if (work) {
        openalexPdfs = work.pdfUrls;
        pmcid = pmcid ?? work.pmcid;
        arxivId = arxivId ?? work.arxivId;
      }
    } catch {
      // OpenAlex failure is not fatal, the next rung still runs
    }
    for (const url of openalexPdfs) {
      const text = await downloadPdf(url);
      if (text) return { source_id: "openalex", url, text };
    }

    if (email) {
      tried.push("unpaywall");
      try {
        const record = await unpaywallLookup(doi, email);
        for (const url of record?.pdfUrls ?? []) {
          if (openalexPdfs.includes(url)) continue;
          const text = await downloadPdf(url);
          if (text) return { source_id: "unpaywall", url, text };
        }
      } catch {
        // Unpaywall failure falls through to arXiv
      }
    } else {
      tried.push("unpaywall (skipped: no PAPERRAID_EMAIL set)");
    }

    tried.push("semantic openAccessPdf");
    const semanticUrl = await semanticOpenPdf(doi);
    if (semanticUrl && !openalexPdfs.includes(semanticUrl)) {
      const text = await downloadPdf(semanticUrl);
      if (text) return { source_id: "semantic", url: semanticUrl, text };
    }
  }

  if (arxivId) {
    tried.push("arxiv html");
    const html = await arxivHtml(arxivId);
    if (html) {
      const text = htmlToText(html);
      if (text.length >= 500) return { source_id: "arxiv", url: `https://arxiv.org/html/${arxivId}`, text };
    }
    tried.push("arxiv pdf");
    const pdf = await arxivPdf(arxivId);
    if (pdf) {
      const text = await pdfBytesToText(pdf);
      if (text.length >= 200) return { source_id: "arxiv", url: `https://arxiv.org/pdf/${arxivId}`, text };
    }
  }

  if (pmcid) {
    tried.push("pmc");
    const xml = await pmcFullTextXml(pmcid);
    if (xml) {
      const text = xmlToText(xml);
      if (text.length >= 500) {
        return { source_id: "pmc", url: `https://pmc.ncbi.nlm.nih.gov/articles/PMC${pmcid}/`, text };
      }
    }
  }

  tried.push("semantic snippet");
  const snippets = await semanticSnippets(claimSentence.slice(0, 300), 3);
  const best = snippets.find((hit) => hit.text.length >= 80);
  if (best) return { source_id: "semantic", url: "https://api.semanticscholar.org/graph/v1/snippet/search", text: normaliseText(best.text) };

  return {
    reason:
      tried.length === 1 && tried[0].startsWith("semantic snippet")
        ? "no DOI, arXiv id, PMC id or URL to follow for this reference"
        : `no open access full text found (tried: ${tried.join(", ")})`,
    tried,
  };
}
