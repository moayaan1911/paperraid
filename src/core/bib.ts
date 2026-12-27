/**
 * @notice BibTeX parser for PaperRaid: reads @entry{key, field = value} blocks into Reference rows.
 * @author moayaan.eth
 */

import type { Reference } from "../types/session.js";

interface RawEntry {
  type: string;
  key: string;
  fields: Record<string, string>;
  raw: string;
}

/**
 * Read one brace balanced value starting at index.
 *
 * @param text Full bib text.
 * @param start Index of the opening brace.
 * @returns Value without the outer braces and the index after the closing brace.
 */
function readBraced(text: string, start: number): { value: string; next: number } {
  let depth = 0;
  let i = start;
  for (; i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") {
      depth -= 1;
      if (depth === 0) return { value: text.slice(start + 1, i), next: i + 1 };
    }
  }
  return { value: text.slice(start + 1), next: text.length };
}

/**
 * Parse every entry in a .bib file.
 *
 * @param input BibTeX source text.
 * @returns Entries with their type, key and fields.
 */
export function parseBibEntries(input: string): RawEntry[] {
  const entries: RawEntry[] = [];
  let i = 0;

  while (i < input.length) {
    const at = input.indexOf("@", i);
    if (at < 0) break;
    // Skip @comment and @preamble blocks.
    const brace = input.indexOf("{", at);
    const paren = input.indexOf("(", at);
    const open = brace >= 0 && (paren < 0 || brace < paren) ? brace : paren;
    if (open < 0) break;

    const type = input.slice(at + 1, open).trim().toLowerCase();
    const closeChar = input[open] === "{" ? "}" : ")";

    if (type === "comment" || type === "preamble" || type === "string") {
      // Skip the whole block.
      if (closeChar === "}") {
        const { next } = readBraced(input, open);
        i = next;
      } else {
        i = open + 1;
      }
      continue;
    }

    // Find the entry end by tracking brace and paren depth.
    let depth = 0;
    let j = open;
    for (; j < input.length; j += 1) {
      const ch = input[j];
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0 && closeChar === "}") break;
      } else if (ch === "(") depth += 1;
      else if (ch === ")") {
        depth -= 1;
        if (depth === 0 && closeChar === ")") break;
      }
    }
    const entryText = input.slice(at, j + 1);
    const inner = input.slice(open + 1, j);

    const comma = inner.indexOf(",");
    const key = (comma >= 0 ? inner.slice(0, comma) : inner).trim();
    const fieldsText = comma >= 0 ? inner.slice(comma + 1) : "";
    const fields = parseFields(fieldsText);

    entries.push({ type, key, fields, raw: entryText.replace(/\s+/g, " ").trim() });
    i = j + 1;
  }

  return entries;
}

/**
 * Parse the field area of one bib entry.
 *
 * @param text Everything after "key," up to the closing brace.
 * @returns Field name to raw value map, names lowercased.
 */
function parseFields(text: string): Record<string, string> {
  const fields: Record<string, string> = {};
  let i = 0;

  while (i < text.length) {
    // Field name
    while (i < text.length && /[\s,]/.test(text.charAt(i))) i += 1;
    if (i >= text.length) break;
    const nameStart = i;
    while (i < text.length && /[A-Za-z0-9_-]/.test(text.charAt(i))) i += 1;
    const name = text.slice(nameStart, i).toLowerCase();
    if (!name) {
      i += 1;
      continue;
    }
    while (i < text.length && /\s/.test(text.charAt(i))) i += 1;
    if (text[i] !== "=") continue;
    i += 1;
    while (i < text.length && /\s/.test(text.charAt(i))) i += 1;

    let value = "";
    if (text[i] === "{") {
      const { value: v, next } = readBraced(text, i);
      value = v;
      i = next;
    } else if (text[i] === '"') {
      i += 1;
      const start = i;
      while (i < text.length && text[i] !== '"') i += 1;
      value = text.slice(start, i);
      i += 1;
    } else {
      const start = i;
      while (i < text.length && text[i] !== "," && text[i] !== "\n") i += 1;
      value = text.slice(start, i);
    }
    fields[name] = value.trim();
    while (i < text.length && text[i] !== ",") i += 1;
    i += 1;
  }

  return fields;
}

/**
 * Strip outer braces and squash whitespace.
 *
 * @param value Raw field value.
 * @returns Cleaned text.
 */
function clean(value: string | undefined): string {
  if (!value) return "";
  return value
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Split a BibTeX author field into names.
 *
 * @param value The author field.
 * @returns Author names in order.
 */
export function splitAuthors(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(/\s+and\s+/i)
    .map((a) => clean(a))
    .filter((a) => a.length > 0);
}

/**
 * Convert parsed bib entries into session references.
 *
 * @param input BibTeX source text.
 * @returns Reference rows with status unchecked.
 */
export function parseBib(input: string): Reference[] {
  return parseBibEntries(input).map((entry) => {
    const title = clean(entry.fields.title);
    const yearRaw = clean(entry.fields.year);
    const yearMatch = yearRaw.match(/\d{4}/);
    const doi = clean(entry.fields.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    const url = clean(entry.fields.url);
    const eprint = clean(entry.fields.eprint);
    const archivePrefix = clean(entry.fields.archiveprefix || entry.fields.eprinttype);

    const ref: Reference = {
      id: entry.key,
      raw: entry.raw,
      status: "unchecked",
    };
    if (title) ref.title = title;
    const authors = splitAuthors(entry.fields.author);
    if (authors.length) ref.authors = authors;
    if (yearMatch) ref.year = Number(yearMatch[0]);
    if (doi) ref.doi = doi;
    if (url) ref.url = url;
    if (eprint) {
      ref.eprint = /arxiv/i.test(archivePrefix) || /^\d{4}\.\d{4,5}/.test(eprint)
        ? `arxiv:${eprint.replace(/^arxiv:/i, "")}`
        : eprint;
    }
    if (!doi && !url && !eprint) {
      ref.note = "no DOI, URL or arXiv id in the entry";
    }
    return ref;
  });
}
