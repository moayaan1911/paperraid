/**
 * @notice OpenAlex work lookup for PaperRaid: given a DOI it returns the open access PDF links and the PMC / arXiv ids linked to the work. Free, keyless, polite User-Agent. The response is validated with a schema before it is read.
 * @author moayaan.eth
 */
import * as z from "zod/v4";
import { HttpError, fetchJsonValidated } from "../util/http.js";
import { cacheGet, cacheKey, cacheSet } from "../util/cache.js";
import { encodeDoiPath } from "./crossref.js";

const BASE = "https://api.openalex.org";
const CACHE_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const OpenAlexLocationSchema = z.object({
  pdf_url: z.string().nullable().optional(),
  landing_page_url: z.string().nullable().optional(),
  is_oa: z.boolean().optional(),
}).loose();

const OpenAlexWorkSchema = z.object({
  id: z.string().optional(),
  ids: z.object({
    pmcid: z.string().optional(),
    arxiv: z.string().optional(),
    pmid: z.string().optional(),
  }).loose().optional(),
  open_access: z.object({
    is_oa: z.boolean().optional(),
    oa_url: z.string().nullable().optional(),
  }).loose().optional(),
  best_oa_location: OpenAlexLocationSchema.nullable().optional(),
  locations: z.array(OpenAlexLocationSchema).optional(),
}).loose();

/**
 * Open access pointers for one work.
 */
export interface OpenAlexLookup {
  /** Candidate PDF links, best first. */
  pdfUrls: string[];
  /** Landing page of the best open access copy, when present. */
  landingUrl?: string;
  /** PMC id without the PMC prefix, for example 4221854. */
  pmcid?: string;
  /** arXiv id, for example 1304.1068. */
  arxivId?: string;
}

function digitsFromPmcUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  const match = /(?:pmc\/articles\/|pmc\/)?(?:PMC)?(\d{4,})/i.exec(value);
  return match?.[1];
}

function arxivIdFromUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  const match = /arxiv\.org\/(?:abs|pdf|html)\/([^/?#]+?)(?:v\d+)?(?:\.pdf)?$/i.exec(value);
  return match?.[1];
}

/**
 * Look up one DOI on OpenAlex.
 *
 * @param doi Bare DOI.
 * @returns Open access pointers, or null when OpenAlex has no record for the DOI.
 */
export async function openalexWork(doi: string): Promise<OpenAlexLookup | null> {
  const key = cacheKey("openalex", doi.toLowerCase());
  const cached = await cacheGet(key, CACHE_TTL_MS);
  if (cached) {
    try {
      return JSON.parse(cached) as OpenAlexLookup;
    } catch {
      // Corrupt cache entry, fall through to the network call
    }
  }

  let work: z.infer<typeof OpenAlexWorkSchema>;
  try {
    work = await fetchJsonValidated(`${BASE}/works/doi:${encodeDoiPath(doi)}`, OpenAlexWorkSchema);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }

  const urls: string[] = [];
  const push = (value?: string | null) => {
    if (value && !urls.includes(value)) urls.push(value);
  };
  push(work.best_oa_location?.pdf_url);
  push(work.open_access?.oa_url);
  for (const location of work.locations ?? []) push(location.pdf_url);

  const lookup: OpenAlexLookup = {
    pdfUrls: urls.filter((u) => /\.pdf($|\?)/i.test(u) || u.includes("pdf")),
    landingUrl: work.best_oa_location?.landing_page_url ?? undefined,
    pmcid: digitsFromPmcUrl(work.ids?.pmcid),
    arxivId: arxivIdFromUrl(work.ids?.arxiv),
  };

  await cacheSet(key, JSON.stringify(lookup));
  return lookup;
}
