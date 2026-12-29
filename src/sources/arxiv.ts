/**
 * @notice arXiv client for PaperRaid: arXiv id extraction from a reference and full text download through the arXiv HTML view, falling back to the PDF. Requests are paced to one every three seconds, the limit in the arXiv API terms of use.
 * @author moayaan.eth
 */
import { USER_AGENT, fetchText } from "../util/http.js";
import { cacheGet, cacheKey, cacheSet } from "../util/cache.js";

const ARXIV_MIN_INTERVAL_MS = 3_000;
const ARXIV_SEARCH_CACHE_TTL_MS = 3 * 24 * 60 * 60 * 1000;
let lastArxivCall = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wait until the next arXiv request slot is free.
 */
async function paceArxiv(): Promise<void> {
  const wait = lastArxivCall + ARXIV_MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastArxivCall = Date.now();
}

/**
 * Pull an arXiv id out of an eprint field, an arXiv DOI or an arXiv URL.
 *
 * @param eprint Optional eprint value from the bib entry.
 * @param doi Optional DOI, checked for the 10.48550/arXiv.* form.
 * @param url Optional URL, checked for arxiv.org links.
 * @returns The bare arXiv id, or undefined.
 */
export function arxivIdOf(eprint?: string, doi?: string, url?: string): string | undefined {
  const clean = (value: string) => value.replace(/^arxiv:/i, "").replace(/v\d+$/i, "").trim();
  if (eprint && /^(\d{4}\.\d{4,5}|[a-z-]+\/\d{7})/i.test(clean(eprint))) return clean(eprint);

  const doiMatch = doi ? /^10\.48550\/arxiv\.(.+)$/i.exec(doi.trim()) : null;
  if (doiMatch?.[1]) return clean(doiMatch[1]);

  const urlMatch = url ? /arxiv\.org\/(?:abs|pdf|html)\/([^/?#]+?)(?:v\d+)?(?:\.pdf)?(?:[?#]|$)/i.exec(url) : null;
  if (urlMatch?.[1]) return clean(urlMatch[1]);
  return undefined;
}

/**
 * Fetch the arXiv HTML rendering of a paper as plain text.
 *
 * @param arxivId Bare arXiv id, for example 1706.03762.
 * @returns The page HTML, or null when arXiv has no HTML view for this id.
 */
export async function arxivHtml(arxivId: string): Promise<string | null> {
  await paceArxiv();
  try {
    return await fetchText(`https://arxiv.org/html/${encodeURIComponent(arxivId)}`, { timeoutMs: 30_000 });
  } catch {
    return null;
  }
}

/**
 * Fetch the arXiv PDF for a paper.
 *
 * @param arxivId Bare arXiv id.
 * @returns The PDF bytes, or null when the download fails.
 */
export async function arxivPdf(arxivId: string): Promise<Uint8Array | null> {
  await paceArxiv();
  try {
    const response = await fetch(`https://arxiv.org/pdf/${encodeURIComponent(arxivId)}`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    return null;
  }
}

/**
 * One prior-work hit from the arXiv API search feed.
 */
export interface ArxivSearchHit {
  arxivId: string;
  title: string;
  year?: number;
  authors: string[];
  abstract?: string;
  doi?: string;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function cleanXmlText(value: string): string {
  return decodeXmlEntities(value).replace(/\s+/g, " ").trim();
}

function isPlausibleArxivId(value: string): boolean {
  return /^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})$/i.test(value);
}

/**
 * Parse an arXiv API Atom feed into search hits.
 *
 * @param xml Atom feed body returned by the arXiv query endpoint.
 * @returns Entries in feed order. Entries without an id or a title are skipped.
 */
export function parseArxivFeed(xml: string): ArxivSearchHit[] {
  const entries = xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  const hits: ArxivSearchHit[] = [];
  for (const entry of entries) {
    const idMatch = /<id>\s*([^<]+?)\s*<\/id>/i.exec(entry);
    const titleMatch = /<title>\s*([\s\S]*?)\s*<\/title>/i.exec(entry);
    if (!idMatch?.[1] || !titleMatch?.[1]) continue;
    const arxivId = idMatch[1].replace(/^.*\/abs\//i, "").replace(/v\d+$/i, "").trim();
    const title = cleanXmlText(titleMatch[1]);
    if (!arxivId || !title || !isPlausibleArxivId(arxivId)) continue;

    const publishedMatch = /<published>\s*([^<]+?)\s*<\/published>/i.exec(entry);
    const yearText = publishedMatch?.[1]?.trim() ?? "";
    const year = /^\d{4}/.test(yearText) ? Number(yearText.slice(0, 4)) : undefined;

    const authors: string[] = [];
    for (const match of entry.matchAll(/<author>\s*<name>\s*([\s\S]*?)\s*<\/name>\s*<\/author>/gi)) {
      const name = cleanXmlText(match[1] ?? "");
      if (name.length > 0) authors.push(name);
    }

    const summaryMatch = /<summary>\s*([\s\S]*?)\s*<\/summary>/i.exec(entry);
    const doiMatch = /<arxiv:doi[^>]*>\s*([\s\S]*?)\s*<\/arxiv:doi>/i.exec(entry);

    hits.push({
      arxivId,
      title,
      year,
      authors,
      abstract: summaryMatch?.[1] ? cleanXmlText(summaryMatch[1]) : undefined,
      doi: doiMatch?.[1] ? cleanXmlText(doiMatch[1]) : undefined,
    });
  }
  return hits;
}

/**
 * Search arXiv with a structured query in their syntax, for example `all:agentic AND all:blockchain`.
 *
 * @param searchQuery arXiv query string.
 * @param maxResults Maximum number of entries, capped at 50.
 * @returns Parsed entries in relevance order.
 */
export async function arxivSearch(searchQuery: string, maxResults = 10): Promise<ArxivSearchHit[]> {
  const capped = Math.min(Math.max(Math.trunc(maxResults), 1), 50);
  const key = cacheKey("arxiv-search", searchQuery.toLowerCase(), String(capped));
  const cached = await cacheGet(key, ARXIV_SEARCH_CACHE_TTL_MS);
  if (cached) {
    try {
      return JSON.parse(cached) as ArxivSearchHit[];
    } catch {
      // Corrupt cache entry, fall through to the network call
    }
  }
  await paceArxiv();
  const params = new URLSearchParams({ search_query: searchQuery, max_results: String(capped) });
  const xml = await fetchText(`https://export.arxiv.org/api/query?${params.toString()}`, { timeoutMs: 30_000 });
  const hits = parseArxivFeed(xml);
  await cacheSet(key, JSON.stringify(hits));
  return hits;
}
