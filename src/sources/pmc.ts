/**
 * @notice PubMed Central client for PaperRaid: fetches the full text XML of an open access PMC article through the NCBI E-utilities efetch endpoint. Free and keyless; bulk use is capped at three requests per second by NCBI.
 * @author moayaan.eth
 */
import { fetchText } from "../util/http.js";

const EFETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi";
const MIN_INTERVAL_MS = 400;
let lastPmcCall = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Pull the numeric PMC id out of a URL, an id field or a bare value. A plain URL with digits
 * in its path must not be read as a PMC id, so the match needs PMC context.
 *
 * @param value Any of PMC4221854, pmc/articles/4221854 or a pmc.ncbi.nlm.nih.gov article URL.
 * @returns The digits only, or undefined.
 */
export function pmcIdOf(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d{4,}$/.test(trimmed)) return trimmed;
  const match = /(?:pmc\.ncbi\.nlm\.nih\.gov\/articles\/|ncbi\.nlm\.nih\.gov\/pmc\/articles\/|\/pmc\/articles\/|(?:^|[^a-z])pmc\/?)(?:PMC)?(\d{4,})/i.exec(trimmed);
  if (match) return match[1];
  const bare = /^PMC(\d{4,})$/i.exec(trimmed);
  return bare ? bare[1] : undefined;
}

/**
 * Fetch the full text XML of a PMC article.
 *
 * @param pmcId Numeric PMC id without the PMC prefix.
 * @returns The XML text, or null when PMC returns an error or the record has no full text.
 */
export async function pmcFullTextXml(pmcId: string): Promise<string | null> {
  const wait = lastPmcCall + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastPmcCall = Date.now();

  try {
    const url = `${EFETCH}?db=pmc&id=${encodeURIComponent(pmcId)}&retmode=xml`;
    const xml = await fetchText(url, { timeoutMs: 60_000 });
    // A record without open access full text comes back as a stub with an error element
    if (/<pmc-articleset\s*\/>/.test(xml) || /<error>/.test(xml)) return null;
    return xml;
  } catch {
    return null;
  }
}
