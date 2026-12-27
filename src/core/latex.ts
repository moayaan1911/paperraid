/**
 * @notice LaTeX helpers for PaperRaid: comment stripping, section extraction, citation extraction, sentence splitting.
 * @author moayaan.eth
 */

export interface TexSection {
  name: string;
  text: string;
  start_offset: number;
  end_offset: number;
}

export interface TexCitation {
  ref_id: string;
  section?: string;
  offset: number;
}

export interface TexParseResult {
  sections: TexSection[];
  citations: TexCitation[];
  /** True when \nocite{*} appears, meaning every reference is cited. */
  nocite_all: boolean;
  /** Document body with comments removed. */
  body: string;
}

const CITATION_COMMANDS = [
  "cite",
  "citep",
  "citet",
  "citealp",
  "citealt",
  "citeauthor",
  "citeyear",
  "citeyearpar",
  "citenum",
  "autocite",
  "parencite",
  "textcite",
  "footcite",
  "smartcite",
  "supercite",
  "fullcite",
  "citecf",
];

// (?<!\\) keeps a literal "\\cite" (a line break followed by the letters cite) from matching.
const CITE_RE = new RegExp(
  String.raw`(?<!\\)\\(${CITATION_COMMANDS.join("|")})(\*)?(\s*\[[^\]]*\]){0,2}\s*\{([^}]*)\}`,
  "g",
);

const HEADING_CMD_RE = /\\(chapter|section|subsection|subsubsection)(\*)?\s*(?=\{)/g;

const ABBREVIATIONS = [
  "al.",
  "e.g.",
  "i.e.",
  "etc.",
  "fig.",
  "figs.",
  "eq.",
  "eqs.",
  "vs.",
  "no.",
  "dr.",
  "mr.",
  "mrs.",
  "ms.",
  "prof.",
  "sec.",
  "tab.",
  "ref.",
  "vol.",
  "pp.",
  "p.",
];

/**
 * Remove LaTeX comments: everything from an unescaped % to the end of the line.
 *
 * @param tex Raw LaTeX source.
 * @returns Source without comment text.
 */
export function stripComments(tex: string): string {
  const lines = tex.split("\n");
  const kept: string[] = [];
  for (const line of lines) {
    let out = "";
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === "%") {
        // Count preceding backslashes: an odd number means the % is escaped.
        let backslashes = 0;
        for (let j = i - 1; j >= 0 && line[j] === "\\"; j -= 1) backslashes += 1;
        if (backslashes % 2 === 0) break;
      }
      out += ch;
    }
    kept.push(out);
  }
  return kept.join("\n");
}

/**
 * Split a plain text block into sentences.
 *
 * @param text Text to split.
 * @returns Sentences with the trailing whitespace trimmed.
 */
export function splitSentences(text: string): string[] {
  return splitSentenceSpans(text).map((s) => s.text);
}

/**
 * Split a text block into sentences and keep each one's character offsets. Common abbreviations (et al., e.g., Fig.) do not end a sentence.
 *
 * @param text Text to split.
 * @returns Sentences with start and end offsets into the flattened text.
 */
export function splitSentenceSpans(text: string): Array<{ text: string; start: number; end: number }> {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return [];

  const raw: Array<{ text: string; start: number; end: number }> = [];
  const re = /(?<=[.!?])\s+(?=[A-Z0-9"(\[])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat)) !== null) {
    const piece = flat.slice(last, m.index).trim();
    if (piece) raw.push({ text: piece, start: last, end: m.index });
    last = m.index + m[0].length;
  }
  const tail = flat.slice(last).trim();
  if (tail) raw.push({ text: tail, start: last, end: flat.length });

  // Merge a piece that ends on a known abbreviation into the piece that follows it.
  const merged: Array<{ text: string; start: number; end: number }> = [];
  for (const span of raw) {
    const prev = merged[merged.length - 1];
    const endsWithAbbrev =
      prev !== undefined && ABBREVIATIONS.some((a) => prev.text.toLowerCase().endsWith(a));
    if (prev && endsWithAbbrev) {
      merged[merged.length - 1] = {
        text: `${prev.text} ${span.text}`,
        start: prev.start,
        end: span.end,
      };
    } else {
      merged.push({ ...span });
    }
  }
  return merged;
}

/**
 * Read a brace balanced group that starts at the given "{", keeping nested braces in the value.
 *
 * @param text Text to scan.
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

interface HeadingMatch {
  start: number;
  end: number;
  level: string;
  name: string;
}

/**
 * Find section-like headings, including headings whose title holds nested commands like \emph{}.
 *
 * @param tex Cleaned LaTeX.
 * @returns Headings with the start and end offsets of the whole command.
 */
export function findHeadings(tex: string): HeadingMatch[] {
  const headings: HeadingMatch[] = [];
  for (const m of tex.matchAll(HEADING_CMD_RE)) {
    const start = m.index ?? 0;
    const open = start + m[0].length;
    const group = readBracedGroup(tex, open);
    if (!group) continue;
    const level = m[1];
    if (!level) continue;
    headings.push({
      start,
      end: group.next,
      level,
      name: group.value.replace(/\s+/g, " ").trim(),
    });
  }
  return headings;
}

/**
 * Extract headings and the text that follows each heading.
 *
 * @param tex Cleaned LaTeX (comments removed).
 * @returns Sections with the text each one covers.
 */
export function extractSections(tex: string): TexSection[] {
  const headings = findHeadings(tex);
  const sections: TexSection[] = [];

  if (headings.length === 0) {
    const start = tex.indexOf("\\begin{document}");
    const end = tex.indexOf("\\end{document}");
    const text = start >= 0 && end > start ? tex.slice(start + "\\begin{document}".length, end) : tex;
    return [{ name: "body", text: text.trim(), start_offset: 0, end_offset: tex.length }];
  }

  for (let i = 0; i < headings.length; i += 1) {
    const h = headings[i];
    if (!h) continue;
    const nextStart = headings[i + 1]?.start ?? tex.length;
    sections.push({
      name: h.name,
      text: tex.slice(h.end, nextStart).trim(),
      start_offset: h.start,
      end_offset: nextStart,
    });
  }
  return sections;
}

/**
 * Find every citation command in a text and the keys it cites.
 *
 * @param text Cleaned LaTeX or any text that may carry \cite style commands.
 * @returns Each citation command with its keys and its offset in the text.
 */
export function findCitations(text: string): Array<{ keys: string[]; offset: number }> {
  const found: Array<{ keys: string[]; offset: number }> = [];
  for (const m of text.matchAll(CITE_RE)) {
    const keys = (m[4] ?? "")
      .split(",")
      .map((k) => k.trim())
      .filter((k) => k.length > 0 && k !== "*");
    found.push({ keys, offset: m.index ?? 0 });
  }
  return found;
}

/**
 * Remove citation commands from a sentence, leaving readable text for the evidence ledger.
 *
 * @param sentence Sentence that may carry \cite style commands.
 * @returns Sentence without the citation markup.
 */
export function stripCiteCommands(sentence: string): string {
  return sentence
    .replace(CITE_RE, "")
    .replace(/\s+([.,;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Find every citation command and the reference keys it cites. \nocite{key} counts as a citation (it adds the entry to the bibliography), \nocite{*} marks every reference cited.
 *
 * @param tex Cleaned LaTeX (comments removed).
 * @param sections Sections from extractSections, used to label where each citation sits.
 * @returns One citation row per key, with the section name and source offset.
 */
export function extractCitations(tex: string, sections: TexSection[]): { citations: TexCitation[]; nocite_all: boolean } {
  const citations: TexCitation[] = [];
  let nocite_all = false;

  const nociteRe = /\\nocite\s*\{([^}]*)\}/g;
  for (const m of tex.matchAll(nociteRe)) {
    const raw = (m[1] ?? "").trim();
    if (raw === "*") {
      nocite_all = true;
      continue;
    }
    const offset = m.index ?? 0;
    const section = sectionAt(sections, offset);
    for (const key of raw
      .split(",")
      .map((k) => k.trim())
      .filter((k) => k.length > 0)) {
      citations.push({ ref_id: key, section, offset });
    }
  }

  for (const { keys, offset } of findCitations(tex)) {
    const section = sectionAt(sections, offset);
    for (const ref of keys) {
      citations.push({ ref_id: ref, section, offset });
    }
  }

  return { citations, nocite_all };
}

function sectionAt(sections: TexSection[], offset: number): string | undefined {
  let result: string | undefined;
  for (const s of sections) {
    if (offset >= s.start_offset && offset < s.end_offset) result = s.name;
  }
  return result;
}

/**
 * Parse LaTeX into sections, citations and a clean body.
 *
 * @param raw Raw LaTeX source.
 * @returns Sections, citations, nocite flag and the comment-free body.
 */
export function parseTex(raw: string): TexParseResult {
  const body = stripComments(raw);
  const sections = extractSections(body);
  const { citations, nocite_all } = extractCitations(body, sections);
  return { sections, citations, nocite_all, body };
}
