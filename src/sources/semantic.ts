/**
 * @notice Semantic Scholar client for PaperRaid: paper lookup by DOI for an open access PDF link, and the snippet search endpoint used as the last rung of the passage ladder. The snippet search is always pinned to the cited paper, so a snippet from an unrelated paper cannot become its evidence. Free, keyless, 100 requests per 5 minutes shared pool.
 * @author moayaan.eth
 */
import * as z from "zod/v4";
import { fetchJsonValidated } from "../util/http.js";
import { cacheGet, cacheKey, cacheSet } from "../util/cache.js";

const BASE = "https://api.semanticscholar.org/graph/v1";

const S2PaperSchema = z.object({
  paperId: z.string().optional(),
  title: z.string().optional(),
  openAccessPdf: z.object({ url: z.string().nullable().optional() }).loose().nullable().optional(),
  abstract: z.string().nullable().optional(),
}).loose();

const S2SnippetSchema = z.object({
  text: z.string().optional(),
  snippet: z.object({ text: z.string().optional(), snippetKind: z.string().optional() }).loose().optional(),
  paper: z.object({ title: z.string().optional(), corpusId: z.string().optional() }).loose().optional(),
}).loose();

const S2SnippetResponseSchema = z.object({
  data: z.array(S2SnippetSchema).optional(),
}).loose();

/**
 * Snippet search hit.
 */
export interface SnippetHit {
  text: string;
  paperTitle?: string;
}

/**
 * Look up one DOI on Semantic Scholar for an open access PDF link.
 *
 * @param doi Bare DOI.
 * @returns The PDF url when Semantic Scholar has an open access copy, otherwise null.
 */
export async function semanticOpenPdf(doi: string): Promise<string | null> {
  try {
    const fields = "title,openAccessPdf,isOpenAccess";
    const paper = await fetchJsonValidated(`${BASE}/paper/DOI:${encodeURIComponent(doi)}?fields=${fields}`, S2PaperSchema, {
      timeoutMs: 15_000,
      retries: 0,
    });
    const url = paper.openAccessPdf?.url;
    return url && /^https?:\/\//i.test(url) ? url : null;
  } catch {
    return null;
  }
}

/**
 * Search Semantic Scholar snippets for text that matches a claim, restricted to one cited paper.
 *
 * @param query Claim sentence or its key phrase.
 * @param limit Maximum number of snippets.
 * @param paperIds Semantic Scholar paper selector, for example `DOI:10.1000/x` or `ARXIV:1706.03762`. Without it the search would run over the whole corpus and the rung is skipped.
 * @returns Snippet hits, empty when the endpoint is rate limited or fails.
 */
export async function semanticSnippets(query: string, limit = 3, paperIds?: string): Promise<SnippetHit[]> {
  if (!paperIds) return [];
  try {
    const params = new URLSearchParams({ query, limit: String(limit), paperIds });
    const data = await fetchJsonValidated(`${BASE}/snippet/search?${params.toString()}`, S2SnippetResponseSchema, {
      timeoutMs: 15_000,
      retries: 0,
    });
    return (data.data ?? [])
      .map((row) => ({
        text: (row.snippet?.text ?? row.text ?? "").trim(),
        paperTitle: row.paper?.title,
      }))
      .filter((hit) => hit.text.length > 0);
  } catch {
    return [];
  }
}

const SEARCH_CACHE_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const S2SearchPaperSchema = z.object({
  paperId: z.string().optional(),
  title: z.string().nullable().optional(),
  year: z.number().nullable().optional(),
  venue: z.string().nullable().optional(),
  abstract: z.string().nullable().optional(),
  externalIds: z.object({
    DOI: z.string().nullable().optional(),
    ArXiv: z.string().nullable().optional(),
  }).loose().nullable().optional(),
  authors: z.array(z.object({ name: z.string().nullable().optional() }).loose()).optional(),
}).loose();

const S2SearchResponseSchema = z.object({
  total: z.number().optional(),
  data: z.array(S2SearchPaperSchema).optional(),
}).loose();

/**
 * One prior-work hit from the Semantic Scholar relevance search.
 */
export interface SemanticSearchHit {
  doi?: string;
  arxivId?: string;
  title: string;
  year?: number;
  venue?: string;
  authors: string[];
  abstract?: string;
}

/**
 * Relevance search over Semantic Scholar papers by title and abstract text.
 *
 * @param query Free text query.
 * @param limit Maximum number of results, capped at 100.
 * @returns Papers in relevance order. Throws when the endpoint answers with an error such as a 429 so the caller can report the source as unavailable.
 */
export async function semanticSearchPapers(query: string, limit = 10): Promise<SemanticSearchHit[]> {
  const capped = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const key = cacheKey("semantic-search", query.toLowerCase(), String(capped));
  const cached = await cacheGet(key, SEARCH_CACHE_TTL_MS);
  if (cached) {
    try {
      return JSON.parse(cached) as SemanticSearchHit[];
    } catch {
      // Corrupt cache entry, fall through to the network call
    }
  }

  const params = new URLSearchParams({
    query,
    limit: String(capped),
    fields: "title,year,venue,externalIds,authors,abstract",
  });
  const data = await fetchJsonValidated(`${BASE}/paper/search?${params.toString()}`, S2SearchResponseSchema, {
    timeoutMs: 20_000,
    retries: 0,
  });

  const hits: SemanticSearchHit[] = [];
  for (const row of data.data ?? []) {
    const title = (row.title ?? "").trim();
    if (!title) continue;
    const venue = (row.venue ?? "").trim();
    hits.push({
      doi: row.externalIds?.DOI ?? undefined,
      arxivId: row.externalIds?.ArXiv ?? undefined,
      title,
      year: row.year ?? undefined,
      venue: venue.length > 0 ? venue : undefined,
      authors: (row.authors ?? [])
        .map((author) => (author.name ?? "").trim())
        .filter((name) => name.length > 0),
      abstract: row.abstract ?? undefined,
    });
  }

  await cacheSet(key, JSON.stringify(hits));
  return hits;
}
