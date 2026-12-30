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

/** Optional OpenAlex key from the environment: a free key raises the daily budget ten times. */
function openalexKeyParams(): Record<string, string> {
  const key = process.env.PAPERRAID_OPENALEX_KEY?.trim();
  return key && key.length > 0 ? { api_key: key } : {};
}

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
    const keyParams = new URLSearchParams(openalexKeyParams()).toString();
    const base = `${BASE}/works/doi:${encodeDoiPath(doi)}`;
    work = await fetchJsonValidated(keyParams.length > 0 ? `${base}?${keyParams}` : base, OpenAlexWorkSchema);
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

const OpenAlexSearchResultSchema = z.object({
  id: z.string().optional(),
  doi: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  publication_year: z.number().nullable().optional(),
  cited_by_count: z.number().nullable().optional(),
  primary_location: z.object({
    source: z.object({ display_name: z.string().nullable().optional() }).loose().nullable().optional(),
  }).loose().nullable().optional(),
  authorships: z.array(z.object({
    author: z.object({ display_name: z.string().nullable().optional() }).loose().optional(),
  }).loose()).optional(),
  abstract_inverted_index: z.record(z.string(), z.array(z.number())).nullable().optional(),
}).loose();

const OpenAlexSearchResponseSchema = z.object({
  results: z.array(OpenAlexSearchResultSchema).optional(),
}).loose();

/**
 * One prior-work hit from the OpenAlex works search.
 */
export interface OpenAlexSearchHit {
  doi?: string;
  title: string;
  year?: number;
  venue?: string;
  authors: string[];
  abstract?: string;
  citedByCount?: number;
}

/**
 * Rebuild plain abstract text from the OpenAlex inverted index (word to positions).
 *
 * @param index Inverted index from the work record.
 * @returns Plain abstract text, or undefined when the record carries none.
 */
export function abstractFromInvertedIndex(index: Record<string, number[]> | null | undefined): string | undefined {
  if (!index) return undefined;
  const positioned: Array<{ word: string; position: number }> = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const position of positions) {
      if (typeof position === "number" && Number.isFinite(position)) positioned.push({ word, position });
    }
  }
  if (positioned.length === 0) return undefined;
  positioned.sort((a, b) => a.position - b.position);
  return positioned.map((entry) => entry.word).join(" ");
}

/**
 * Search OpenAlex works by title and abstract text, best matches first.
 *
 * @param query Keyword query written into the title_and_abstract.search filter.
 * @param limit Maximum number of results, capped at 50.
 * @returns Works in the API relevance order.
 */
export async function openalexSearchWorks(query: string, limit = 10): Promise<OpenAlexSearchHit[]> {
  const perPage = Math.min(Math.max(Math.trunc(limit), 1), 50);
  const key = cacheKey("openalex-search", query.toLowerCase(), String(perPage));
  const cached = await cacheGet(key, CACHE_TTL_MS);
  if (cached) {
    try {
      return JSON.parse(cached) as OpenAlexSearchHit[];
    } catch {
      // Corrupt cache entry, fall through to the network call
    }
  }

  const params = new URLSearchParams({
    filter: `title_and_abstract.search:${query}`,
    "per-page": String(perPage),
    select: "id,doi,title,publication_year,primary_location,authorships,cited_by_count,abstract_inverted_index",
  });
  for (const [name, value] of Object.entries(openalexKeyParams())) params.set(name, value);
  const response = await fetchJsonValidated(`${BASE}/works?${params.toString()}`, OpenAlexSearchResponseSchema, {
    timeoutMs: 30_000,
  });

  const hits: OpenAlexSearchHit[] = [];
  for (const row of response.results ?? []) {
    const title = (row.title ?? "").trim();
    if (!title) continue;
    const authors = (row.authorships ?? [])
      .map((authorship) => (authorship.author?.display_name ?? "").trim())
      .filter((name) => name.length > 0);
    hits.push({
      doi: row.doi ?? undefined,
      title,
      year: row.publication_year ?? undefined,
      venue: row.primary_location?.source?.display_name ?? undefined,
      authors,
      abstract: abstractFromInvertedIndex(row.abstract_inverted_index ?? undefined),
      citedByCount: row.cited_by_count ?? undefined,
    });
  }

  await cacheSet(key, JSON.stringify(hits));
  return hits;
}

const OpenAlexTopicSchema = z.object({
  display_name: z.string().nullable().optional(),
  count: z.number().nullable().optional(),
  subfield: z.object({ display_name: z.string().nullable().optional() }).loose().nullable().optional(),
  field: z.object({ display_name: z.string().nullable().optional() }).loose().nullable().optional(),
}).loose();

const OpenAlexSourceSchema = z.object({
  id: z.string().optional(),
  display_name: z.string().nullable().optional(),
  issn_l: z.string().nullable().optional(),
  issn: z.array(z.string()).nullable().optional(),
  is_oa: z.boolean().nullable().optional(),
  is_in_doaj: z.boolean().nullable().optional(),
  is_preprint_repository: z.boolean().nullable().optional(),
  apc_usd: z.number().nullable().optional(),
  type: z.string().nullable().optional(),
  works_count: z.number().nullable().optional(),
  cited_by_count: z.number().nullable().optional(),
  host_organization_name: z.string().nullable().optional(),
  homepage_url: z.string().nullable().optional(),
  topics: z.array(OpenAlexTopicSchema).nullable().optional(),
}).loose();

const OpenAlexSourcesResponseSchema = z.object({
  results: z.array(OpenAlexSourceSchema.nullable()).optional(),
}).loose();

/**
 * One venue (journal, conference or preprint repository) from the OpenAlex sources search.
 */
export interface OpenAlexSourceHit {
  id?: string;
  name: string;
  issn?: string;
  issns: string[];
  isOa?: boolean;
  isInDoaj?: boolean;
  isPreprintRepository?: boolean;
  apcUsd?: number | null;
  type?: string;
  worksCount?: number;
  citedByCount?: number;
  publisher?: string;
  homepageUrl?: string;
  /** Names of the venue's top topics, subfields and fields, used for the topical fit note. */
  topicNames: string[];
}

function sourceFromRow(row: z.infer<typeof OpenAlexSourceSchema>): OpenAlexSourceHit | null {
  const name = (row.display_name ?? "").trim();
  if (!name) return null;
  const topicNames: string[] = [];
  for (const topic of row.topics ?? []) {
    for (const value of [topic.display_name, topic.subfield?.display_name, topic.field?.display_name]) {
      const clean = (value ?? "").trim();
      if (clean.length > 0 && !topicNames.includes(clean)) topicNames.push(clean);
    }
  }
  const issns = (row.issn ?? []).filter((value) => typeof value === "string" && value.length > 0);
  return {
    id: row.id ?? undefined,
    name,
    issn: row.issn_l ?? issns[0] ?? undefined,
    issns,
    isOa: row.is_oa ?? undefined,
    isInDoaj: row.is_in_doaj ?? undefined,
    isPreprintRepository: row.is_preprint_repository ?? undefined,
    apcUsd: row.apc_usd ?? null,
    type: row.type ?? undefined,
    worksCount: row.works_count ?? undefined,
    citedByCount: row.cited_by_count ?? undefined,
    publisher: row.host_organization_name ?? undefined,
    homepageUrl: row.homepage_url ?? undefined,
    topicNames: topicNames.slice(0, 12),
  };
}

/**
 * Normalise a venue name for exact comparison: lowercase alphanumerics with single spaces.
 *
 * @param value Venue name from OpenAlex or a prior-work row.
 * @returns Normalised key.
 */
export function normaliseSourceName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Search OpenAlex sources (journals, conferences and preprint repositories) by name.
 *
 * @param query Venue name or a few topic words.
 * @param limit Maximum results, capped at 25.
 * @returns Venues in the API relevance order.
 */
export async function openalexSearchSources(query: string, limit = 10): Promise<OpenAlexSourceHit[]> {
  const perPage = Math.min(Math.max(Math.trunc(limit), 1), 25);
  const key = cacheKey("openalex-sources", query.toLowerCase(), String(perPage));
  const cached = await cacheGet(key, CACHE_TTL_MS);
  if (cached) {
    try {
      return JSON.parse(cached) as OpenAlexSourceHit[];
    } catch {
      // Corrupt cache entry, fall through to the network call
    }
  }

  const params = new URLSearchParams({
    search: query,
    "per-page": String(perPage),
    select:
      "id,display_name,issn_l,issn,is_oa,is_in_doaj,is_preprint_repository,apc_usd,type,works_count,cited_by_count,host_organization_name,homepage_url,topics",
  });
  for (const [name, value] of Object.entries(openalexKeyParams())) params.set(name, value);
  const response = await fetchJsonValidated(`${BASE}/sources?${params.toString()}`, OpenAlexSourcesResponseSchema, {
    timeoutMs: 30_000,
  });

  const hits: OpenAlexSourceHit[] = [];
  for (const row of response.results ?? []) {
    if (!row) continue;
    const hit = sourceFromRow(row);
    if (hit) hits.push(hit);
  }

  await cacheSet(key, JSON.stringify(hits));
  return hits;
}
