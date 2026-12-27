/**
 * @notice arXiv client for PaperRaid: arXiv id extraction from a reference and full text download through the arXiv HTML view, falling back to the PDF. Requests are paced to one every three seconds, the limit in the arXiv API terms of use.
 * @author moayaan.eth
 */
import { USER_AGENT, fetchText } from "../util/http.js";

const ARXIV_MIN_INTERVAL_MS = 3_000;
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
