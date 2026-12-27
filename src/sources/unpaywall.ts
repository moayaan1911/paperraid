/**
 * @notice Unpaywall client for PaperRaid: given a DOI and a contact email it returns the legal open access PDF links. Free, 100,000 calls per day, email parameter required. The response is validated with a schema before it is read.
 * @author moayaan.eth
 */
import * as z from "zod/v4";
import { HttpError, fetchJsonValidated } from "../util/http.js";
import { cacheGet, cacheKey, cacheSet } from "../util/cache.js";
import { encodeDoiPath } from "./crossref.js";

const BASE = "https://api.unpaywall.org/v2";
const CACHE_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const UnpaywallLocationSchema = z.object({
  url_for_pdf: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  host_type: z.string().optional(),
  version: z.string().optional(),
}).loose();

const UnpaywallRecordSchema = z.object({
  is_oa: z.boolean().optional(),
  best_oa_location: UnpaywallLocationSchema.nullable().optional(),
  oa_locations: z.array(UnpaywallLocationSchema).optional(),
}).loose();

/**
 * Open access links for one DOI according to Unpaywall.
 */
export interface UnpaywallLookup {
  pdfUrls: string[];
  isOa: boolean;
}

/**
 * Look up one DOI on Unpaywall.
 *
 * @param doi Bare DOI.
 * @param email Contact email required by the Unpaywall API.
 * @returns Open access pointers, or null when the DOI is unknown or not open access.
 */
export async function unpaywallLookup(doi: string, email: string): Promise<UnpaywallLookup | null> {
  const key = cacheKey("unpaywall", doi.toLowerCase());
  const cached = await cacheGet(key, CACHE_TTL_MS);
  if (cached) {
    try {
      return JSON.parse(cached) as UnpaywallLookup;
    } catch {
      // Corrupt cache entry, fall through to the network call
    }
  }

  let record: z.infer<typeof UnpaywallRecordSchema>;
  try {
    const url = `${BASE}/${encodeDoiPath(doi)}?email=${encodeURIComponent(email)}`;
    record = await fetchJsonValidated(url, UnpaywallRecordSchema);
  } catch (error) {
    if (error instanceof HttpError && (error.status === 404 || error.status === 422)) return null;
    throw error;
  }

  const urls: string[] = [];
  const push = (value?: string | null) => {
    if (value && /^https?:\/\//i.test(value) && !urls.includes(value)) urls.push(value);
  };
  push(record.best_oa_location?.url_for_pdf);
  for (const location of record.oa_locations ?? []) push(location.url_for_pdf);

  const lookup: UnpaywallLookup = { pdfUrls: urls, isOa: record.is_oa === true };
  await cacheSet(key, JSON.stringify(lookup));
  return lookup;
}
