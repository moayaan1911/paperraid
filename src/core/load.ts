/**
 * @notice PaperRaid core loader: reads a .tex + .bib pair (or a PDF fallback), saves draft version 1 and builds the claim-citation map.
 * @author moayaan.eth
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import type { Citation, Claim, Draft, Reference, Section, Session } from "../types/session.js";
import { findCitations, parseTex, splitSentences, splitSentenceSpans, stripCiteCommands } from "./latex.js";
import { parseBib } from "./bib.js";
import { captureDraftSnapshot, carryVerdictsForward } from "./drafts.js";
import { checkAbstractNumbers } from "./consistency.js";
import { loadOrCreateSession, newSessionId, saveSession } from "../util/session.js";
import { LIGATURES } from "../util/ligatures.js";

/** Largest file load_paper will read from disk, in bytes. */
const MAX_INPUT_FILE_BYTES = 10 * 1024 * 1024;

/** Maximum number of keys printed in each mismatch list before the rest is folded into a note. */
const MAX_MISMATCH_KEYS_SHOWN = 20;

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * Directories a file path passed to load_paper may point at. The working directory is always allowed, and PAPERRAID_ALLOWED_ROOTS can add more (separated by the platform path delimiter).
 *
 * @returns Resolved, real directory paths.
 */
export function allowedRoots(): string[] {
  const raw = [process.cwd(), ...(process.env.PAPERRAID_ALLOWED_ROOTS ?? "").split(path.delimiter)];
  const roots: string[] = [];
  for (const entry of raw) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      const real = realpathSync(trimmed);
      if (!roots.includes(real)) roots.push(real);
    } catch {
      // A root that does not exist on this machine is skipped
    }
  }
  return roots;
}

function containsPath(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === "" || (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel));
}

/**
 * Check a file path passed to load_paper: the file must exist, end in one of the allowed
 * extensions, stay inside an allowed root after symlinks are resolved, and fit under the size cap.
 *
 * @param file Path from the tool input.
 * @param label Input name used in error messages.
 * @param extensions Allowed lower case extensions, for example [".tex"].
 * @returns Real path and size of the file.
 * @throws Error when the path is not allowed.
 */
export function assertAllowedFile(file: string, label: string, extensions: string[]): { path: string; size: number } {
  const ext = path.extname(file).toLowerCase();
  if (!extensions.includes(ext)) {
    throw new Error(`${label}: only ${extensions.join(", ")} files can be read, got "${ext || "no extension"}"`);
  }
  let real: string;
  let size: number;
  try {
    real = realpathSync(file);
    size = statSync(real).size;
  } catch {
    throw new Error(`${label}: file not found at "${file}"`);
  }
  const roots = allowedRoots();
  if (!roots.some((root) => containsPath(root, real))) {
    throw new Error(
      `${label}: path "${file}" is outside the allowed roots (${roots.join(", ")}). Set PAPERRAID_ALLOWED_ROOTS to allow another directory.`,
    );
  }
  if (size > MAX_INPUT_FILE_BYTES) {
    throw new Error(`${label}: file is ${size} bytes, over the ${MAX_INPUT_FILE_BYTES} byte limit`);
  }
  return { path: real, size };
}

export interface ReferenceInput {
  id: string;
  title: string;
  authors?: string[];
  year?: number;
  venue?: string;
  doi?: string;
  url?: string;
}

export interface LoadPaperInput {
  /** Path to a .tex file, or the raw LaTeX text. */
  tex?: string;
  /** Path to a .bib file, or the raw BibTeX text. */
  bib?: string;
  /** Path to a PDF, used when no .tex source exists. */
  pdf?: string;
  /** Reference block as JSON, used with the PDF path. */
  references?: ReferenceInput[];
  title?: string;
  session_id?: string;
}

export interface LoadPaperSummary {
  session_id: string;
  draft_version: number;
  sentences: number;
  sections: number;
  references: number;
  in_text_citations: number;
  claims: number;
  /** Cited in the text but missing from the reference list. */
  cited_not_listed: string[];
  /** In the reference list but never cited in the text. */
  listed_not_cited: string[];
  /** References with no DOI, no URL and no arXiv id. */
  references_without_identifier: number;
  notes: string[];
}

export interface LoadPaperResult {
  summary: LoadPaperSummary;
  session: Session;
}

/**
 * Treat a string as a file path when it is single line and the file exists.
 *
 * @param value Path or raw content.
 * @returns Absolute path when it is a readable file, otherwise null.
 */
export function asFile(value: string | undefined): string | null {
  if (!value) return null;
  if (value.includes("\n")) return null;
  try {
    if (existsSync(value) && statSync(value).isFile()) return value;
  } catch {
    return null;
  }
  return null;
}

/**
 * Read a path or raw text input into its text content.
 *
 * @param value Path or raw content.
 * @param label Input name used in error messages.
 * @returns Text content.
 */
export function looksLikePath(value: string): boolean {
  const v = value.trim();
  if (!v || v.includes("\n") || v.length > 400) return false;
  if (/[\\{}@]/.test(v)) return false;
  if (/\s/.test(v)) return false;
  return /^\.?\.?\//.test(v) || v.startsWith("~") || /\.(tex|bib|pdf)$/i.test(v);
}

function readInput(value: string, label: string, extensions: string[]): string {
  const file = asFile(value);
  if (file) return readFileSync(assertAllowedFile(file, label, extensions).path, "utf8");
  if (looksLikePath(value)) {
    throw new Error(`${label}: file not found at "${value}"`);
  }
  return value;
}

/**
 * Parse a thebibliography block when no .bib file was supplied.
 *
 * @param tex Comment-free LaTeX.
 * @returns Reference rows with only id and raw text.
 */
export function parseThebibliography(tex: string): Reference[] {
  const start = tex.indexOf("\\begin{thebibliography}");
  const end = tex.indexOf("\\end{thebibliography}");
  if (start < 0 || end < 0) return [];
  const block = tex.slice(start, end);
  const re = /\\bibitem(?:\[[^\]]*\])?\{([^}]+)\}/g;
  const matches = Array.from(block.matchAll(re));
  const refs: Reference[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    if (!m) continue;
    const from = (m.index ?? 0) + m[0].length;
    const to = matches[i + 1]?.index ?? block.length;
    const raw = block
      .slice(from, to)
      .replace(/\s+/g, " ")
      .trim();
    const id = (m[1] ?? "").trim();
    if (!id) continue;
    const ref: Reference = { id, raw, status: "unchecked" };
    const doiMatch = raw.match(/doi:\s*(10\.[^\s,;]+)/i) ?? raw.match(/https?:\/\/(dx\.)?doi\.org\/(10\.[^\s,;]+)/i);
    if (doiMatch?.[1]) ref.doi = doiMatch[1].replace(/\.$/, "");
    const urlMatch = raw.match(/https?:\/\/[^\s,;]+/);
    if (urlMatch?.[0]) ref.url = urlMatch[0];
    if (!ref.doi && !ref.url) ref.note = "no DOI, URL or arXiv id in the entry";
    refs.push(ref);
  }
  return refs;
}

/**
 * Stable claim id from the reference key and the sentence text, so the same claim keeps the same id across drafts and saved evidence rows stay attached to the sentence they judged.
 *
 * @param refKey Cited reference key.
 * @param sentence Claim sentence without citation markup.
 * @returns Id like `c-1a2b3c4d5e`.
 */
export function claimIdFor(refKey: string, sentence: string): string {
  return `c-${createHash("sha256").update(`${refKey}\u0000${sentence}`).digest("hex").slice(0, 10)}`;
}

/**
 * Move evidence rows and findings from removed claim ids onto the matching claim of the new draft, matched by reference key plus sentence text.
 *
 * @param session Session whose evidence and findings are rewritten in place.
 * @param previousClaims Claims of the draft before this load.
 * @param nextClaims Claims built for the new draft.
 */
function remapCarriedEvidence(session: Session, previousClaims: Claim[], nextClaims: Claim[]): void {
  const live = new Set(nextClaims.map((claim) => claim.id));
  const queues = new Map<string, string[]>();
  for (const claim of nextClaims) {
    const key = `${claim.ref_id ?? ""}\u0000${claim.sentence}`;
    const queue = queues.get(key) ?? [];
    queue.push(claim.id);
    queues.set(key, queue);
  }
  const mapping = new Map<string, string>();
  for (const old of previousClaims) {
    if (live.has(old.id)) continue;
    const queue = queues.get(`${old.ref_id ?? ""}\u0000${old.sentence}`);
    const target = queue?.shift();
    if (target) mapping.set(old.id, target);
  }
  if (mapping.size === 0) return;
  for (const row of session.evidence) {
    const to = mapping.get(row.claim_id);
    if (to) row.claim_id = to;
  }
  for (const finding of session.findings) {
    if (!finding.claim_id) continue;
    const to = mapping.get(finding.claim_id);
    if (to) finding.claim_id = to;
  }
}

/**
 * Build claims from section text: one claim per (sentence, cited key), with a stable id derived from the sentence.
 *
 * @param sections Sections to scan.
 * @param draftVersion Draft version the claims belong to.
 * @returns Claim rows and the total number of citation commands found.
 */
export function buildClaims(sections: Section[], draftVersion: number): { claims: Claim[]; commands: number } {
  const claims: Claim[] = [];
  const seen = new Map<string, number>();
  let commands = 0;

  for (const section of sections) {
    const flat = section.text.replace(/\s+/g, " ").trim();
    const cites = findCitations(flat);
    if (cites.length === 0) continue;
    commands += cites.length;

    const spans = splitSentenceSpans(flat);
    for (const span of spans) {
      const inSpan = cites.filter((c) => c.offset >= span.start && c.offset < span.end);
      if (inSpan.length === 0) continue;
      const keys = Array.from(new Set(inSpan.flatMap((c) => c.keys)));
      for (const key of keys) {
        const sentence = stripCiteCommands(span.text);
        const base = claimIdFor(key, sentence);
        const count = (seen.get(base) ?? 0) + 1;
        seen.set(base, count);
        claims.push({
          id: count === 1 ? base : `${base}-${count}`,
          sentence,
          ref_id: key,
          status: "unchecked",
          draft_version: draftVersion,
          in_tex: true,
        });
      }
    }
  }

  return { claims, commands };
}

/**
 * Load a paper from .tex + .bib (or thebibliography), save draft version 1 and return the summary.
 *
 * @param input Loader input with tex, bib, optional title and session id.
 * @returns Summary counts and the saved session.
 */
export function loadFromTex(input: LoadPaperInput): LoadPaperResult {
  if (input.tex === undefined) throw new Error("tex is required for the LaTeX path");

  const texText = readInput(input.tex, "tex", [".tex"]);
  if (texText.trim().length === 0) throw new Error("tex: input is empty");
  const texFile = asFile(input.tex);
  const parsed = parseTex(texText);

  let references: Reference[];
  let bibFile: string | null = null;
  if (input.bib) {
    bibFile = asFile(input.bib);
    references = parseBib(readInput(input.bib, "bib", [".bib"]));
  } else {
    references = parseThebibliography(parsed.body);
  }

  const sessionId = input.session_id ?? newSessionId();
  const session = loadOrCreateSession(sessionId, input.title ?? "");
  // Keep the outgoing draft's claims and reference ids before this draft replaces them.
  captureDraftSnapshot(session);
  const draftVersion = session.drafts.length + 1;

  const sections: Section[] = parsed.sections.map((s) => ({
    name: s.name,
    text: s.text,
    start_offset: s.start_offset,
    end_offset: s.end_offset,
  }));

  const citations: Citation[] = parsed.citations.map((c) => ({
    ref_id: c.ref_id,
    section: c.section,
    offset: c.offset,
  }));

  const { claims, commands } = buildClaims(sections, draftVersion);

  const citedKeys = Array.from(new Set(citations.map((c) => c.ref_id)));
  const listedKeys = references.map((r) => r.id);
  const listedSet = new Set(listedKeys);
  const citedSet = new Set(citedKeys);

  const cited_not_listed = parsed.nocite_all ? [] : citedKeys.filter((k) => !listedSet.has(k));
  const listed_not_cited = parsed.nocite_all ? [] : listedKeys.filter((k) => !citedSet.has(k));

  const referencePath = texFile ?? undefined;
  const consistency = checkAbstractNumbers(parsed.body);
  const draft: Draft = {
    version: draftVersion,
    ...(referencePath ? { path: referencePath } : {}),
    hash: sha256(texText),
    created: new Date().toISOString(),
    source: "human",
    consistency,
  };

  session.title = input.title ?? session.title;
  session.input = {
    ...session.input,
    ...(texFile ? { tex: texFile } : {}),
    ...(bibFile ? { bib: bibFile } : {}),
  };
  session.drafts.push(draft);
  remapCarriedEvidence(session, session.claims, claims);
  carryVerdictsForward(session, claims);
  session.sections = sections;
  session.references = references;
  session.citations = citations;
  session.claims = claims;

  const sentences = sections.reduce((n, s) => n + splitSentences(s.text).length, 0);
  const notes: string[] = [];
  if (parsed.nocite_all) notes.push("\\nocite{*} present: every reference counts as cited");
  if (consistency.abstract_found && consistency.missing_count > 0) {
    const sample = consistency.missing.slice(0, 5).map((item) => item.number).join(", ");
    notes.push(
      `abstract check: ${consistency.missing_count} number(s) in the abstract appear nowhere in the body or tables: ${sample}`,
    );
  }
  if (input.bib === undefined) {
    notes.push(references.length > 0 ? "references parsed from thebibliography (no .bib supplied)" : "no .bib and no thebibliography: reference list is empty");
  }
  const shownCited = cited_not_listed.slice(0, MAX_MISMATCH_KEYS_SHOWN);
  if (cited_not_listed.length > shownCited.length) {
    notes.push(`${cited_not_listed.length - shownCited.length} more cited-but-not-listed keys not shown`);
  }
  const shownListed = listed_not_cited.slice(0, MAX_MISMATCH_KEYS_SHOWN);
  if (listed_not_cited.length > shownListed.length) {
    notes.push(`${listed_not_cited.length - shownListed.length} more listed-but-not-cited keys not shown`);
  }

  const summary: LoadPaperSummary = {
    session_id: sessionId,
    draft_version: draftVersion,
    sentences,
    sections: sections.length,
    references: references.length,
    in_text_citations: citations.length,
    claims: claims.length,
    cited_not_listed: shownCited,
    listed_not_cited: shownListed,
    references_without_identifier: references.filter((r) => !r.doi && !r.url && !r.eprint).length,
    notes,
  };

  saveSession(session);
  return { summary, session };
}

/**
 * Load a paper from a PDF when no LaTeX source exists. The host agent passes the reference block as JSON; each entry's title is checked against the PDF text.
 *
 * @param input Loader input with pdf path and references array.
 * @returns Summary counts and the saved session.
 */
export async function loadFromPdf(input: LoadPaperInput): Promise<LoadPaperResult> {
  if (!input.pdf) throw new Error("pdf is required for the PDF path");
  const pdfFile = asFile(input.pdf);
  if (!pdfFile) throw new Error(`pdf: file not found at "${input.pdf}"`);
  const pdfPath = assertAllowedFile(pdfFile, "pdf", [".pdf"]).path;

  const parser = new PDFParse({ data: readFileSync(pdfPath) });
  const extracted = await parser.getText();
  await parser.destroy();
  const pdfText = extracted.text;
  const normalisedPdf = normalisePdfText(pdfText);

  const notes: string[] = [];
  const references: Reference[] = (input.references ?? []).map((r) => {
    const key = r.id.trim();
    const title = r.title?.trim() ?? "";
    const found = title.length > 0 && normalisedPdf.includes(normalisePdfText(title));
    const ref: Reference = {
      id: key,
      raw: [r.authors?.join(", "), title, r.venue, r.year].filter(Boolean).join(". "),
      status: "unchecked",
    };
    if (title) ref.title = title;
    if (r.authors?.length) ref.authors = r.authors;
    if (r.year) ref.year = r.year;
    if (r.doi) ref.doi = r.doi;
    if (r.url) ref.url = r.url;
    if (title) {
      ref.note = found ? "title found in PDF text" : "title NOT found in PDF text";
      if (!found) notes.push(`reference ${key}: title not found in the PDF text`);
    }
    return ref;
  });

  if (!input.references) notes.push("no references JSON supplied: PDF path cannot read the reference list on its own");
  notes.push("PDF path has no \\cite keys, so the in-text vs reference list check needs the LaTeX path");

  const sessionId = input.session_id ?? newSessionId();
  const session = loadOrCreateSession(sessionId, input.title ?? "");
  // Keep the outgoing draft's claims and reference ids before this draft replaces them.
  captureDraftSnapshot(session);
  const draftVersion = session.drafts.length + 1;

  const sections: Section[] = [{ name: "pdf", text: pdfText }];
  const draft: Draft = {
    version: draftVersion,
    path: pdfFile,
    hash: sha256(pdfText),
    created: new Date().toISOString(),
    source: "human",
  };

  session.title = input.title ?? session.title;
  session.input = { ...session.input, pdf: pdfFile };
  session.drafts.push(draft);
  session.sections = sections;
  session.references = references;
  session.citations = [];
  session.claims = [];

  const summary: LoadPaperSummary = {
    session_id: sessionId,
    draft_version: draftVersion,
    sentences: splitSentences(pdfText).length,
    sections: 1,
    references: references.length,
    in_text_citations: 0,
    claims: 0,
    cited_not_listed: [],
    listed_not_cited: [],
    references_without_identifier: references.filter((r) => !r.doi && !r.url && !r.eprint).length,
    notes,
  };

  saveSession(session);
  return { summary, session };
}

export function normalisePdfText(s: string): string {
  return s
    .replace(/[\uFB00-\uFB06]/g, (ch) => LIGATURES[ch] ?? ch)
    .replace(/\u00AD/g, "")
    .replace(/(\w)-\s+(\w)/g, "$1$2")
    .replace(/\s+/g, " ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .toLowerCase()
    .trim();
}
