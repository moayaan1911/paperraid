/**
 * @notice Semantic Scholar client for PaperRaid: paper lookup by DOI for an open access PDF link, and the snippet search endpoint used as the last rung of the passage ladder. Free, keyless, 100 requests per 5 minutes shared pool.
 * @author moayaan.eth
 */
import { fetchJson } from "../util/http.js";

const BASE = "https://api.semanticscholar.org/graph/v1";

interface S2Paper {
  paperId?: string;
  title?: string;
  openAccessPdf?: { url?: string | null } | null;
  abstract?: string | null;
}

interface S2Snippet {
  text?: string;
  snippet?: { text?: string; snippetKind?: string };
  paper?: { title?: string; corpusId?: string };
}

interface S2SnippetResponse {
  data?: S2Snippet[];
}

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
    const paper = await fetchJson<S2Paper>(`${BASE}/paper/DOI:${encodeURIComponent(doi)}?fields=${fields}`, {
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
 * Search Semantic Scholar snippets for text that matches a claim.
 *
 * @param query Claim sentence or its key phrase.
 * @param limit Maximum number of snippets.
 * @returns Snippet hits, empty when the endpoint is rate limited or fails.
 */
export async function semanticSnippets(query: string, limit = 3): Promise<SnippetHit[]> {
  try {
    const params = new URLSearchParams({ query, limit: String(limit) });
    const data = await fetchJson<S2SnippetResponse>(`${BASE}/snippet/search?${params.toString()}`, {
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
