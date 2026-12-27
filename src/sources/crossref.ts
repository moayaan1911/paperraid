/**
 * @notice Crossref REST client for PaperRaid: DOI lookup, bibliographic title search, and retraction notice lookup. Free, no key, polite pool User-Agent. Crossref is the registration agency for publisher DOIs; Zenodo and arXiv DOIs answer 404 here and are resolved by DataCite instead. Responses are validated with a schema before they are read.
 * @author moayaan.eth
 */

import * as z from "zod/v4";
import { HttpError, fetchJsonValidated } from "../util/http.js";

const BASE = "https://api.crossref.org";

/**
 * Encode a DOI for a URL path the way Crossref documents: keep "/" and angle brackets raw, escape only what would break the URL.
 *
 * @param doi Bare DOI.
 * @returns Path-safe DOI.
 */
export function encodeDoiPath(doi: string): string {
  return doi
    .replace(/%/g, "%25")
    .replace(/#/g, "%23")
    .replace(/\?/g, "%3F")
    .replace(/\s+/g, "%20");
}

export interface WorkMeta {
  doi: string;
  title: string;
  year?: number;
  authors: string[];
  type?: string;
  venue?: string;
}

export interface RetractionNotice {
  doi: string;
  type: string;
  date?: string;
}

const DatePartsSchema = z.object({ "date-parts": z.array(z.array(z.number())).optional() }).loose();

const CrossrefItemSchema = z.object({
  DOI: z.string().optional(),
  title: z.array(z.string()).optional(),
  "container-title": z.array(z.string()).optional(),
  author: z.array(z.object({
    given: z.string().optional(),
    family: z.string().optional(),
    name: z.string().optional(),
  }).loose()).optional(),
  type: z.string().optional(),
  issued: DatePartsSchema.optional(),
  "published-print": DatePartsSchema.optional(),
  "published-online": DatePartsSchema.optional(),
  "update-to": z.array(z.object({
    DOI: z.string().optional(),
    type: z.string().optional(),
    updated: DatePartsSchema.optional(),
  }).loose()).optional(),
}).loose();

const CrossrefSingleSchema = z.object({ message: CrossrefItemSchema.optional() }).loose();
const CrossrefListSchema = z.object({
  message: z.object({ items: z.array(CrossrefItemSchema).optional() }).loose().optional(),
}).loose();

type CrossrefItem = z.infer<typeof CrossrefItemSchema>;

function yearOf(item: CrossrefItem): number | undefined {
  for (const key of ["issued", "published-print", "published-online"] as const) {
    const y = item[key]?.["date-parts"]?.[0]?.[0];
    if (typeof y === "number") return y;
  }
  return undefined;
}

function authorsOf(item: CrossrefItem): string[] {
  return (item.author ?? [])
    .map((a) => {
      if (a.family && a.given) return `${a.family}, ${a.given}`;
      return a.family ?? a.name ?? a.given ?? "";
    })
    .filter((s) => s.length > 0);
}

function toMeta(item: CrossrefItem): WorkMeta | null {
  if (!item.DOI) return null;
  return {
    doi: item.DOI,
    title: (item.title ?? [""])[0] ?? "",
    year: yearOf(item),
    authors: authorsOf(item),
    type: item.type,
    venue: (item["container-title"] ?? [""])[0] || undefined,
  };
}

/**
 * Look up one DOI on Crossref.
 *
 * @param doi Bare DOI, for example 10.1038/nature12373.
 * @returns Work metadata, or null when Crossref answers 404 (try DataCite next).
 */
export async function crossrefDoi(doi: string): Promise<WorkMeta | null> {
  try {
    const data = await fetchJsonValidated(`${BASE}/works/${encodeDoiPath(doi)}`, CrossrefSingleSchema);
    return data.message ? toMeta(data.message) : null;
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

/**
 * Search Crossref by title (and optional author and year). Used for references that carry no DOI.
 *
 * @param title Reference title.
 * @param author Optional first author name.
 * @param year Optional publication year.
 * @returns Up to five candidate works.
 */
export async function crossrefSearch(title: string, author?: string, year?: number): Promise<WorkMeta[]> {
  const params = new URLSearchParams({
    "query.bibliographic": author ? `${title} ${author}` : title,
    rows: "5",
  });
  if (year) params.set("filter", `from-pub-date:${year - 1},until-pub-date:${year + 1}`);
  const data = await fetchJsonValidated(`${BASE}/works?${params.toString()}`, CrossrefListSchema);
  const items = data.message?.items ?? [];
  return items.map(toMeta).filter((m): m is WorkMeta => m !== null);
}

/**
 * Find update records (corrections, retractions) that point at a DOI. Crossref stores retraction notices as their own records whose update-to field names the retracted DOI.
 *
 * @param doi DOI of the cited work.
 * @returns Notices whose update-to type is retraction.
 */
export async function crossrefRetractionNotices(doi: string): Promise<RetractionNotice[]> {
  const params = new URLSearchParams({ filter: `updates:${doi}`, rows: "5" });
  const data = await fetchJsonValidated(`${BASE}/works?${params.toString()}`, CrossrefListSchema);
  const items = data.message?.items ?? [];
  const notices: RetractionNotice[] = [];
  for (const item of items) {
    const updates = item["update-to"] ?? [];
    const isRetraction = updates.some((u) => u.type === "retraction") || item.type === "retraction";
    if (isRetraction && item.DOI) {
      notices.push({
        doi: item.DOI,
        type: "retraction",
        date: item.issued?.["date-parts"]?.[0]?.join("-"),
      });
    }
  }
  return notices;
}
