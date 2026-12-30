/**
 * @notice Evidence helpers for PaperRaid: text cleanup, deterministic passage matching, hashing, fetched-text storage and the passage ladder that walks OpenAlex, Unpaywall, arXiv, PMC and Semantic Scholar to find the full text behind a reference. Outbound downloads are restricted to https, release response bodies on every path, cap the bytes they read and refuse private network addresses.
 * @author moayaan.eth
 */
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import type { Reference } from "../types/session.js";
import { cacheGet, cacheKey, cacheSet, paperraidHome } from "../util/cache.js";
import { HttpError, USER_AGENT } from "../util/http.js";
import { LIGATURES } from "../util/ligatures.js";
import { openalexWork } from "../sources/openalex.js";
import { unpaywallLookup } from "../sources/unpaywall.js";
import { arxivHtml, arxivIdOf, arxivPdf } from "../sources/arxiv.js";
import { pmcFullTextXml, pmcIdOf } from "../sources/pmc.js";
import { semanticOpenPdf, semanticSnippets } from "../sources/semantic.js";
import { normaliseDoi } from "./check.js";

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

function codePointToString(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return "";
  if (code >= 0xd800 && code <= 0xdfff) return "";
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

/**
 * Decode the small set of HTML entities that appear in scholarly pages. Out of range numeric entities are dropped instead of throwing.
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
    .replace(/&#(\d+);/g, (_, code: string) => codePointToString(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => codePointToString(parseInt(code, 16)));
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
  const source = body ? (body[1] ?? xml) : xml;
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
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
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

/** Shortest quote the gate will consider, in characters and in words. A single common word is not evidence. */
const MIN_QUOTE_CHARS = 20;
const MIN_QUOTE_WORDS = 4;

/**
 * Check that a quote really appears in a fetched document text.
 *
 * Typographic punctuation is folded on both sides before the comparison, so a quote typed with straight
 * quotes still matches a source that prints curly ones, and an en dash matches a hyphen. Quotes shorter
 * than the minimum length are rejected so a single word cannot pass as evidence.
 *
 * @param quote Quote given by the host agent.
 * @param docText Normalised document text.
 * @returns True when the normalised quote is long enough and is a substring of the normalised text.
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
  if (needle.length < MIN_QUOTE_CHARS) return false;
  if (needle.split(" ").filter((word) => word.length > 0).length < MIN_QUOTE_WORDS) return false;
  return fold(docText).includes(needle);
}

/**
 * Document text together with where it came from.
 */
export interface FetchedDocument {
  source_id: string;
  url: string;
  text: string;
  /** Cache key of the stored text, when the reference had an identifier to remember it by. */
  doc_key?: string | null;
}

/**
 * Why a document could not be fetched.
 */
/**
 * Marks the last tried rung when it failed on a 429, so the miss reason says "rate limited" instead of reading as "not found".
 *
 * @param error Error thrown by the rung.
 * @param tried Rung names pushed so far.
 */
function markRateLimited(error: unknown, tried: string[]): void {
  if (error instanceof HttpError && error.status === 429 && tried.length > 0) {
    const last = tried[tried.length - 1] ?? "";
    if (last !== "" && !last.includes("rate limited")) tried[tried.length - 1] = `${last} (rate limited)`;
  }
}

export interface FetchMiss {
  reason: string;
  tried: string[];
}

const MAX_PDF_BYTES = 40 * 1024 * 1024;
const MAX_TEXT_CHARS = 5 * 1024 * 1024;
const DOC_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function pdfBytesToText(bytes: Uint8Array): Promise<string> {
  const parser = new PDFParse({ data: Buffer.from(bytes) });
  try {
    const extracted = await parser.getText();
    return normaliseText(extracted.text ?? "").slice(0, MAX_TEXT_CHARS);
  } finally {
    await parser.destroy();
  }
}

/**
 * Whether a literal IP address is loopback, private, link local, multicast or otherwise not a public internet host.
 *
 * @param address IPv4 or IPv6 address.
 * @returns True when the download should refuse the address.
 */
function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const parts = address.split(".").map(Number);
    const a = parts[0] ?? 0;
    const b = parts[1] ?? 0;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (parts[2] ?? 0) === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped?.[1]) return isPrivateAddress(mapped[1]);
    return false;
  }
  return true;
}

function hostAllowedByEnv(hostname: string): boolean {
  const raw = process.env.PAPERRAID_ALLOWED_HOSTS?.trim();
  if (!raw) return true;
  const host = hostname.toLowerCase();
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0)
    .some((entry) => host === entry.replace(/^\./, "") || host.endsWith(`.${entry.replace(/^\./, "")}`));
}

/**
 * Resolve a host name with a short deadline, so a dead resolver cannot stall the ladder.
 *
 * @param host Host name to resolve.
 * @param ms Deadline in milliseconds.
 * @returns Addresses, or null when the lookup failed or timed out.
 */
function lookupWithTimeout(host: string, ms: number): Promise<Array<{ address: string }> | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    timer.unref?.();
    lookup(host, { all: true, verbatim: true }).then(
      (addresses) => {
        clearTimeout(timer);
        resolve(addresses);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

/**
 * Check that a URL from an API response is safe to download: https only, no local host names, on the optional host allowlist (PAPERRAID_ALLOWED_HOSTS), resolves to public addresses only, and the fetch refuses redirects.
 *
 * @param raw Candidate URL from OpenAlex, Unpaywall or Semantic Scholar.
 * @returns True when the download may proceed.
 */
async function isFetchableUrl(raw: string): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  if (!host) return false;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (!hostAllowedByEnv(host)) return false;
  if (isIP(host)) return !isPrivateAddress(host);
  const addresses = await lookupWithTimeout(host, 2_500);
  if (!addresses) return false;
  return addresses.every((entry) => !isPrivateAddress(entry.address));
}

/**
 * Read a response body while it is still under the byte cap. The check streams chunk by chunk, so a response without a content-length header cannot be buffered without limit.
 *
 * @param response Fetch response.
 * @param maxBytes Byte cap.
 * @returns The body bytes, or null when the body is missing, over the cap, or unreadable.
 */
async function readBodyCapped(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  if (!response.body) {
    const whole = new Uint8Array(await response.arrayBuffer());
    return whole.byteLength > maxBytes ? null : whole;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function downloadPdf(url: string): Promise<string | null> {
  if (!(await isFetchableUrl(url))) return null;
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(60_000),
      redirect: "error",
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    const type = response.headers.get("content-type") ?? "";
    if (/text\/html|application\/xhtml/i.test(type)) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }

    const bytes = await readBodyCapped(response, MAX_PDF_BYTES);
    if (!bytes) return null;
    // Sniff the header instead of trusting content-type: some repositories serve a PDF as text/plain
    const head = Buffer.from(bytes.subarray(0, 5)).toString("latin1");
    if (!head.startsWith("%PDF-")) return null;

    const text = await pdfBytesToText(bytes);
    return text.length >= 200 ? text : null;
  } catch {
    return null;
  }
}

interface DocManifestEntry {
  text_hash: string;
  url: string;
  source_id: string;
}

/**
 * Remember which stored text belongs to a reference, so the next run reads it from disk instead of downloading and parsing the same PDF again.
 *
 * @param docKey Cache key from the reference identifier (doi:..., arxiv:..., pmc:..., url:...).
 * @param doc Fetched document that was stored.
 * @param hashText sha256 hash of the stored text.
 */
export async function rememberDocument(docKey: string | null | undefined, doc: FetchedDocument, hashText: string): Promise<void> {
  if (!docKey) return;
  if (!/^[0-9a-f]{64}$/.test(hashText)) return;
  const entry: DocManifestEntry = { text_hash: hashText, url: doc.url, source_id: doc.source_id };
  await cacheSet(cacheKey("doc", docKey), JSON.stringify(entry));
}

async function recallDocument(docKey: string): Promise<FetchedDocument | null> {
  const cached = await cacheGet(cacheKey("doc", docKey), DOC_CACHE_TTL_MS);
  if (!cached) return null;
  try {
    const parsed = JSON.parse(cached) as Partial<DocManifestEntry>;
    if (typeof parsed.text_hash !== "string" || typeof parsed.url !== "string" || typeof parsed.source_id !== "string") return null;
    const text = await readFetchedText(parsed.text_hash);
    if (!text) return null;
    return { source_id: parsed.source_id, url: parsed.url, text, doc_key: docKey };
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
 * Walk the passage ladder for one reference: OpenAlex OA PDF, Unpaywall, arXiv HTML then PDF, PMC XML, Semantic Scholar snippet pinned to the cited paper. A document fetched before is read back from the local text store instead of being downloaded again.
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
  const docKey = doi ? `doi:${doi}` : arxivId ? `arxiv:${arxivId}` : pmcid ? `pmc:${pmcid}` : ref.url?.trim() ? `url:${ref.url.trim()}` : null;

  if (docKey) {
    const recalled = await recallDocument(docKey);
    if (recalled) return recalled;
  }

  if (doi) {
    tried.push("openalex");
    try {
      const work = await openalexWork(doi);
      if (work) {
        openalexPdfs = work.pdfUrls;
        pmcid = pmcid ?? work.pmcid;
        arxivId = arxivId ?? work.arxivId;
      }
    } catch (error) {
      markRateLimited(error, tried);
      // OpenAlex failure is not fatal, the next rung still runs
    }
    for (const url of openalexPdfs) {
      const text = await downloadPdf(url);
      if (text) return { source_id: "openalex", url, text, doc_key: docKey };
    }

    if (email) {
      tried.push("unpaywall");
      try {
        const record = await unpaywallLookup(doi, email);
        for (const url of record?.pdfUrls ?? []) {
          if (openalexPdfs.includes(url)) continue;
          const text = await downloadPdf(url);
          if (text) return { source_id: "unpaywall", url, text, doc_key: docKey };
        }
      } catch (error) {
        markRateLimited(error, tried);
        // Unpaywall failure falls through to arXiv
      }
    } else {
      tried.push("unpaywall (skipped: no PAPERRAID_EMAIL set)");
    }

    tried.push("semantic openAccessPdf");
    try {
      const semanticUrl = await semanticOpenPdf(doi);
      if (semanticUrl && !openalexPdfs.includes(semanticUrl)) {
        const text = await downloadPdf(semanticUrl);
        if (text) return { source_id: "semantic", url: semanticUrl, text, doc_key: docKey };
      }
    } catch (error) {
      markRateLimited(error, tried);
      // Semantic Scholar failure falls through to the snippet rung
    }
  }

  if (arxivId) {
    tried.push("arxiv html");
    try {
      const html = await arxivHtml(arxivId);
      if (html) {
        const text = htmlToText(html).slice(0, MAX_TEXT_CHARS);
        if (text.length >= 500) return { source_id: "arxiv", url: `https://arxiv.org/html/${arxivId}`, text, doc_key: docKey };
      }
    } catch (error) {
      markRateLimited(error, tried);
      // A page that fails to convert is skipped and the PDF rung still runs
    }
    tried.push("arxiv pdf");
    try {
      const pdf = await arxivPdf(arxivId);
      if (pdf) {
        const text = await pdfBytesToText(pdf);
        if (text.length >= 200) return { source_id: "arxiv", url: `https://arxiv.org/pdf/${arxivId}`, text, doc_key: docKey };
      }
    } catch (error) {
      markRateLimited(error, tried);
      // A PDF that fails to parse is skipped and the next rung still runs
    }
  }

  if (pmcid) {
    tried.push("pmc");
    try {
      const xml = await pmcFullTextXml(pmcid);
      if (xml) {
        const text = xmlToText(xml).slice(0, MAX_TEXT_CHARS);
        if (text.length >= 500) {
          return { source_id: "pmc", url: `https://pmc.ncbi.nlm.nih.gov/articles/PMC${pmcid}/`, text, doc_key: docKey };
        }
      }
    } catch (error) {
      markRateLimited(error, tried);
      // PMC XML that fails to convert is skipped
    }
  }

  const paperFilter = doi ? `DOI:${doi}` : arxivId ? `ARXIV:${arxivId}` : pmcid ? `PMCID:${pmcid}` : null;
  if (paperFilter) {
    tried.push("semantic snippet");
    try {
      const snippets = await semanticSnippets(claimSentence.slice(0, 300), 3, paperFilter);
      const best = snippets.find((hit) => hit.text.length >= 80);
      if (best) {
        return {
          source_id: "semantic",
          url: "https://api.semanticscholar.org/graph/v1/snippet/search",
          text: normaliseText(best.text).slice(0, MAX_TEXT_CHARS),
          doc_key: docKey,
        };
      }
    } catch (error) {
      markRateLimited(error, tried);
      // Snippet search is best effort and never blocks the ladder result
    }
  } else {
    tried.push("semantic snippet (skipped: no DOI, arXiv or PMC id to pin the paper)");
  }

  const nothingToFollow = !doi && !arxivId && !pmcid && !ref.url;
  return {
    reason: nothingToFollow ? "no DOI, arXiv id, PMC id or URL to follow for this reference" : `no open access full text found (tried: ${tried.join(", ")})`,
    tried,
  };
}
