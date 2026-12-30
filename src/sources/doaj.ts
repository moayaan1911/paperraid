/**
 * @notice DOAJ (Directory of Open Access Journals) lookup for PaperRaid: given an ISSN it returns the journal's article processing charge record (whether an APC exists, the list price, the waiver flag). Free, keyless. A journal with no DOAJ record returns null.
 * @author moayaan.eth
 */
import * as z from "zod/v4";
import { cacheGet, cacheKey, cacheSet } from "../util/cache.js";
import { HttpError, fetchJsonValidated } from "../util/http.js";

const BASE = "https://doaj.org/api/v3/search/journals";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const DoajApcSchema = z.object({
  has_apc: z.boolean().optional(),
  max: z.array(z.object({ price: z.number().optional(), currency: z.string().optional() }).loose()).optional(),
  url: z.string().optional(),
}).loose();

const DoajJournalSchema = z.object({
  bibjson: z.object({
    title: z.string().optional(),
    apc: DoajApcSchema.optional(),
    waiver: z.object({ has_waiver: z.boolean().optional(), url: z.string().optional() }).loose().optional(),
  }).loose(),
}).loose();

const DoajResponseSchema = z.object({
  total: z.number().optional(),
  results: z.array(DoajJournalSchema).optional(),
}).loose();

/**
 * The article processing charge facts from one DOAJ journal record.
 */
export interface DoajApc {
  hasApc?: boolean;
  maxPrice?: number;
  currency?: string;
  url?: string;
  hasWaiver?: boolean;
  waiverUrl?: string;
}

/**
 * Normalise an ISSN to the 1234-567X form the DOAJ search expects.
 *
 * @param value ISSN with or without the hyphen.
 * @returns Normalised ISSN, or undefined when it is not eight digits.
 */
export function normaliseIssn(value: string): string | undefined {
  const clean = value.replace(/[^0-9Xx]/g, "").toUpperCase();
  if (clean.length !== 8) return undefined;
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
}

/**
 * Look up the DOAJ charge record for a journal by ISSN.
 *
 * @param issn Journal ISSN (print or electronic).
 * @returns Charge record, or null when DOAJ has no record for the ISSN.
 */
export async function doajJournalApc(issn: string): Promise<DoajApc | null> {
  const norm = normaliseIssn(issn);
  if (!norm) return null;
  const key = cacheKey("doaj-issn", norm);
  const cached = await cacheGet(key, CACHE_TTL_MS);
  if (cached) {
    try {
      return JSON.parse(cached) as DoajApc | null;
    } catch {
      // Corrupt cache entry, fall through to the network call
    }
  }

  let record: DoajApc | null = null;
  try {
    const response = await fetchJsonValidated(`${BASE}/issn:${norm}?pageSize=1`, DoajResponseSchema, {
      timeoutMs: 20_000,
    });
    const journal = (response.results ?? [])[0];
    if (journal) {
      const apc = journal.bibjson.apc;
      const waiver = journal.bibjson.waiver;
      record = {
        hasApc: apc?.has_apc,
        maxPrice: apc?.max?.[0]?.price,
        currency: apc?.max?.[0]?.currency,
        url: apc?.url,
        hasWaiver: waiver?.has_waiver,
        waiverUrl: waiver?.url,
      };
    }
  } catch (error) {
    if (error instanceof HttpError && (error.status === 404 || error.status === 400)) record = null;
    else throw error;
  }

  await cacheSet(key, JSON.stringify(record));
  return record;
}
