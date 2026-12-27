/**
 * @notice DataCite REST client for PaperRaid: DOI lookup and title search for repository DOIs (Zenodo, arXiv, institutional repositories). Free, no key. Used after Crossref answers 404. Responses are validated with a schema before they are read.
 * @author moayaan.eth
 */

import * as z from "zod/v4";
import { HttpError, fetchJsonValidated } from "../util/http.js";
import { encodeDoiPath, type WorkMeta } from "./crossref.js";

const BASE = "https://api.datacite.org";

const DataCiteRecordSchema = z.object({
  id: z.string().optional(),
  attributes: z.object({
    doi: z.string().optional(),
    titles: z.array(z.object({ title: z.string().optional() }).loose()).optional(),
    creators: z.array(z.object({ name: z.string().optional() }).loose()).optional(),
    publicationYear: z.union([z.number(), z.string()]).optional(),
    publisher: z.string().optional(),
    types: z.object({ resourceTypeGeneral: z.string().optional() }).loose().optional(),
  }).loose().optional(),
}).loose();

const DataCiteSingleSchema = z.object({ data: DataCiteRecordSchema.optional() }).loose();
const DataCiteListSchema = z.object({ data: z.array(DataCiteRecordSchema).optional() }).loose();

type DataCiteRecord = z.infer<typeof DataCiteRecordSchema>;

function toMeta(record: DataCiteRecord): WorkMeta | null {
  const a = record.attributes;
  if (!a) return null;
  const doi = a.doi ?? record.id;
  if (!doi) return null;
  const year = typeof a.publicationYear === "string" ? Number(a.publicationYear) : a.publicationYear;
  return {
    doi,
    title: a.titles?.[0]?.title ?? "",
    year: year !== undefined && Number.isFinite(year) ? Number(year) : undefined,
    authors: (a.creators ?? []).map((c) => c.name ?? "").filter((s) => s.length > 0),
    type: a.types?.resourceTypeGeneral,
    venue: a.publisher,
  };
}

/**
 * Look up one DOI on DataCite.
 *
 * @param doi Bare DOI, for example 10.5281/zenodo.21394562.
 * @returns Work metadata, or null when DataCite answers 404.
 */
export async function dataciteDoi(doi: string): Promise<WorkMeta | null> {
  try {
    const data = await fetchJsonValidated(`${BASE}/dois/${encodeDoiPath(doi)}`, DataCiteSingleSchema);
    return data.data ? toMeta(data.data) : null;
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

/**
 * Search DataCite by title. Used for references that carry no DOI and were not found on Crossref.
 *
 * @param title Reference title.
 * @returns Up to five candidate works.
 */
export async function dataciteSearch(title: string): Promise<WorkMeta[]> {
  const params = new URLSearchParams({ query: title, "page[size]": "5" });
  const data = await fetchJsonValidated(`${BASE}/dois?${params.toString()}`, DataCiteListSchema);
  return (data.data ?? []).map(toMeta).filter((m): m is WorkMeta => m !== null);
}
