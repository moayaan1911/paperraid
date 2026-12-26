/**
 * @notice DataCite REST client for PaperRaid: DOI lookup and title search for repository DOIs (Zenodo, arXiv, institutional repositories). Free, no key. Used after Crossref answers 404.
 * @author moayaan.eth
 */

import { HttpError, fetchJson } from "../util/http.js";
import { encodeDoiPath, type WorkMeta } from "./crossref.js";

const BASE = "https://api.datacite.org";

interface DataCiteAttributes {
  doi?: string;
  titles?: Array<{ title?: string }>;
  creators?: Array<{ name?: string }>;
  publicationYear?: number | string;
  publisher?: string;
  types?: { resourceTypeGeneral?: string };
}

interface DataCiteRecord {
  id?: string;
  attributes?: DataCiteAttributes;
}

interface DataCiteList {
  data?: DataCiteRecord[];
}

function toMeta(record: DataCiteRecord): WorkMeta | null {
  const a = record.attributes;
  if (!a) return null;
  const doi = a.doi ?? record.id;
  if (!doi) return null;
  const year = typeof a.publicationYear === "string" ? Number(a.publicationYear) : a.publicationYear;
  return {
    doi,
    title: a.titles?.[0]?.title ?? "",
    year: Number.isFinite(year) ? (year as number) : undefined,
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
    const data = await fetchJson<{ data?: DataCiteRecord }>(`${BASE}/dois/${encodeDoiPath(doi)}`);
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
  const data = await fetchJson<DataCiteList>(`${BASE}/dois?${params.toString()}`);
  return (data.data ?? []).map(toMeta).filter((m): m is WorkMeta => m !== null);
}
