/**
 * @notice Abstract number consistency check for PaperRaid: every number printed in the abstract should also appear in the body text or in a table, and a number that appears nowhere else is flagged for verification. Deterministic code over the .tex text, no model call.
 * @author moayaan.eth
 */
import type { ConsistencyReport, MissingNumber } from "../types/session.js";
import { stripCiteCommands } from "./latex.js";

/** One number found in the text, with the precision it was printed at. */
export interface NumberToken {
  raw: string;
  value: number;
  decimals: number;
}

/** A contiguous slice of the source text. */
export interface TextBlock {
  text: string;
  start: number;
  end: number;
}

/** Most flagged numbers listed in one report; the rest are counted in a note. */
export const MAX_MISSING_LISTED = 20;

// A number that does not start inside a word (x402 and H100 are skipped) and may carry a sign, thousands separators, decimals or a leading dot (.05).
const NUMBER_RE = /(?<![\p{L}\p{N}_])-?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)/gu;

// Citation, reference and label commands carry numbers of their own (bib keys like smith2020) that are not claims.
const STRIP_COMMANDS_RE =
  /\\(?:ref|eqref|pageref|autoref|cref|Cref|label|url|includegraphics|usepackage|documentclass|bibliography|bibliographystyle)(?:\[[^\]]*\])?\{[^}]*\}/g;

const ENV_BOUNDARY_RE = /\\(?:begin|end)\{[^}]*\}(?:\[[^\]]*\])?/g;

const TABLE_ENV_RE =
  /\\begin\{(table\*?|tablex\*?|sidewaystable\*?|longtable\*?|tabular\*?|tabularx|tabu|supertabular)\}[\s\S]*?\\end\{\1\}/g;

const BIBLIOGRAPHY_RE = /\\begin\{thebibliography\}[\s\S]*?\\end\{thebibliography\}/g;

/**
 * Strip LaTeX markup that would inject numbers of its own while keeping the prose and its numbers.
 *
 * @param text Raw LaTeX or plain text.
 * @returns Text with command names, braces, citation commands and reference keys removed.
 */
export function cleanForNumbers(text: string): string {
  let cleaned = stripCiteCommands(text);
  // \href{url}{text} keeps its display text but the URL is not a claim number.
  cleaned = cleaned.replace(/\\href\s*\{[^}]*\}/g, " ");
  // A LaTeX thin space inside a number (1\,234) is a thousands separator.
  cleaned = cleaned.replace(/\\,/g, ",");
  cleaned = cleaned.replace(STRIP_COMMANDS_RE, " ");
  cleaned = cleaned.replace(ENV_BOUNDARY_RE, " ");
  cleaned = cleaned.replace(/\\[a-zA-Z]+\*?/g, " ");
  cleaned = cleaned.replace(/\\([%&$#_{}])/g, "$1");
  cleaned = cleaned.replace(/[{}$~^_]/g, " ");
  return cleaned;
}

/**
 * Extract every number from a text, with the precision it was printed at.
 *
 * @param text Text that may carry LaTeX markup.
 * @returns Number tokens in reading order.
 */
export function extractNumbers(text: string): NumberToken[] {
  const cleaned = cleanForNumbers(text);
  const tokens: NumberToken[] = [];
  for (const match of cleaned.matchAll(NUMBER_RE)) {
    const raw = match[0];
    const value = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(value)) continue;
    const dot = raw.indexOf(".");
    const decimals = dot >= 0 ? raw.length - dot - 1 : 0;
    tokens.push({ raw, value, decimals });
  }
  return tokens;
}

/**
 * Whether two printed numbers agree at the lower precision of the two: 92.4 matches 92.41 but not 89.1.
 *
 * @param a First number token.
 * @param b Second number token.
 * @returns True when the values round to the same printed precision.
 */
export function numbersMatch(a: NumberToken, b: NumberToken): boolean {
  if (a.value === b.value) return true;
  const decimals = Math.min(a.decimals, b.decimals);
  const tolerance = 0.5 * 10 ** -decimals + 1e-9;
  return Math.abs(a.value - b.value) <= tolerance;
}

/**
 * Read a brace balanced group starting at an opening brace.
 *
 * @param text Source text.
 * @param open Index of the opening brace.
 * @returns Inner text and the index after the closing brace, or null when unbalanced.
 */
function readBracedGroup(text: string, open: number): { value: string; next: number } | null {
  if (text[open] !== "{") return null;
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") {
      depth -= 1;
      if (depth === 0) return { value: text.slice(open + 1, i), next: i + 1 };
    }
  }
  return null;
}

/**
 * Slice the document body between \begin{document} and \end{document}, or return the text when those are absent.
 *
 * @param tex Comment-free LaTeX.
 * @returns The document body.
 */
function documentBody(tex: string): string {
  const begin = tex.indexOf("\\begin{document}");
  const end = tex.lastIndexOf("\\end{document}");
  if (begin >= 0 && end > begin) return tex.slice(begin + "\\begin{document}".length, end);
  return tex;
}

/**
 * Find the abstract block: \begin{abstract}...\end{abstract} first, then \abstract{...}.
 *
 * @param tex Document body.
 * @returns The abstract text and its offsets, or null when no abstract exists.
 */
export function findAbstract(tex: string): TextBlock | null {
  const beginMatch = /\\begin\{abstract\}/i.exec(tex);
  if (beginMatch) {
    const start = beginMatch.index;
    const innerStart = start + beginMatch[0].length;
    const endMatch = /\\end\{abstract\}/i.exec(tex.slice(innerStart));
    if (endMatch) {
      const end = innerStart + endMatch.index + endMatch[0].length;
      return { text: tex.slice(innerStart, innerStart + endMatch.index), start, end };
    }
  }
  const cmd = /\\abstract\s*\{/.exec(tex);
  if (cmd) {
    const open = cmd.index + cmd[0].length - 1;
    const group = readBracedGroup(tex, open);
    if (group) return { text: group.value, start: cmd.index, end: group.next };
  }
  return null;
}

/**
 * Find table environments (table, tabular, longtable and friends) as text blocks.
 *
 * @param tex Document body.
 * @returns One block per table environment found.
 */
export function findTables(tex: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  for (const match of tex.matchAll(TABLE_ENV_RE)) {
    const start = match.index ?? 0;
    blocks.push({ text: match[0], start, end: start + match[0].length });
  }
  return blocks;
}

/**
 * Take the sentence around a number from the cleaned abstract text.
 *
 * @param text Abstract text.
 * @param raw The number exactly as printed.
 * @returns A short context line, at most 240 characters.
 */
function contextFor(text: string, raw: string): string {
  const clean = cleanForNumbers(text).replace(/\s+/g, " ").trim();
  const idx = clean.indexOf(raw);
  if (idx < 0) return clean.slice(0, 160).trim();
  const start = clean.lastIndexOf(". ", idx) + 1;
  const stop = clean.indexOf(". ", idx);
  const end = stop >= 0 ? stop + 1 : Math.min(clean.length, idx + 160);
  return clean.slice(start, end).trim().slice(0, 240);
}

/**
 * Remove the given blocks from a text (blocks must come from that same text).
 *
 * @param text Source text.
 * @param blocks Blocks to cut out.
 * @returns Text without the blocks.
 */
function withoutBlocks(text: string, blocks: TextBlock[]): string {
  let out = text;
  for (const block of [...blocks].sort((a, b) => b.start - a.start)) {
    out = `${out.slice(0, block.start)} ${out.slice(block.end)}`;
  }
  return out;
}

/**
 * Check that every number printed in the abstract also appears in the body text or in a table. Numbers that appear nowhere else are flagged for verification.
 *
 * @param tex Comment-free LaTeX of the draft.
 * @returns The consistency report for that draft.
 */
export function checkAbstractNumbers(tex: string): ConsistencyReport {
  const report: ConsistencyReport = {
    abstract_found: false,
    tables_found: 0,
    abstract_numbers: 0,
    in_tables: 0,
    in_body_only: 0,
    missing_count: 0,
    missing: [],
    notes: [],
  };

  const body = documentBody(tex);
  const abstract = findAbstract(body);
  if (!abstract) {
    report.notes.push("no abstract found (\\begin{abstract} or \\abstract{...}): abstract number check skipped");
    return report;
  }
  report.abstract_found = true;

  const withoutAbstract = `${body.slice(0, abstract.start)} ${body.slice(abstract.end)}`;
  const tables = findTables(withoutAbstract);
  report.tables_found = tables.length;
  if (tables.length === 0) {
    report.notes.push("no table environment found: numbers were checked against the body text only");
  }

  const tableNumbers = extractNumbers(tables.map((t) => t.text).join("\n"));
  const bodyOnly = withoutBlocks(withoutAbstract, tables).replace(BIBLIOGRAPHY_RE, " ");
  const bodyNumbers = extractNumbers(bodyOnly);

  const seen = new Set<string>();
  const missingAll: MissingNumber[] = [];
  for (const token of extractNumbers(abstract.text)) {
    const key = String(token.value);
    if (seen.has(key)) continue;
    seen.add(key);
    if (tableNumbers.some((other) => numbersMatch(token, other))) {
      report.in_tables += 1;
    } else if (bodyNumbers.some((other) => numbersMatch(token, other))) {
      report.in_body_only += 1;
    } else {
      missingAll.push({ number: token.raw, context: contextFor(abstract.text, token.raw) });
    }
  }

  report.abstract_numbers = seen.size;
  report.missing_count = missingAll.length;
  report.missing = missingAll.slice(0, MAX_MISSING_LISTED);
  if (missingAll.length > MAX_MISSING_LISTED) {
    report.notes.push(`${missingAll.length - MAX_MISSING_LISTED} more flagged numbers not shown`);
  }
  return report;
}
