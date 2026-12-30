/**
 * @notice Session model for PaperRaid. One JSON session file per paper under ~/.paperraid/sessions/<id>.json. Every tool reads and writes the same session so the loop survives across agent turns.
 * @author moayaan.eth
 */
import * as z from "zod/v4";

export type DraftSource = "human" | "agent" | "mixed";

export type ReferenceStatus =
  | "found"
  | "not_found"
  | "retracted"
  | "mismatch"
  | "unchecked";

export type ClaimStatus = "supported" | "unsupported" | "not_verified" | "unchecked";

export type EvidenceVerdict = "supported" | "unsupported" | "not_verified";

export type Severity = "critical" | "major" | "minor";

/** A claim as it stood when its draft was left. */
export interface DraftClaimSnapshot {
  id: string;
  sentence: string;
  ref_id?: string;
  status: ClaimStatus;
}

/** Claims, reference ids and section names of one draft, captured before the next draft replaced them. */
export interface DraftSnapshot {
  claims: DraftClaimSnapshot[];
  reference_ids: string[];
  section_names: string[];
}

/** One abstract number that appears nowhere in the body text or the tables. */
export interface MissingNumber {
  number: string;
  context: string;
}

/** Abstract number consistency report for one draft. */
export interface ConsistencyReport {
  abstract_found: boolean;
  tables_found: number;
  abstract_numbers: number;
  in_tables: number;
  in_body_only: number;
  missing_count: number;
  missing: MissingNumber[];
  notes: string[];
}

export interface Draft {
  version: number;
  path?: string;
  hash?: string;
  created: string;
  source: DraftSource;
  /** Snapshot of claims, reference ids and section names, taken when the next draft was loaded. */
  snapshot?: DraftSnapshot;
  /** Abstract number check computed when this draft was loaded. */
  consistency?: ConsistencyReport;
}

export interface OutlineSection {
  section: string;
  purpose: string;
}

export interface Section {
  name: string;
  text: string;
  start_offset?: number;
  end_offset?: number;
}

export interface Reference {
  /** Key used in the claim-citation map, normally the BibTeX key. */
  id: string;
  /** Raw reference text as it appeared in the paper. */
  raw: string;
  title?: string;
  authors?: string[];
  year?: number;
  doi?: string;
  /** URL from the entry, for web references that have no DOI. */
  url?: string;
  /** arXiv id (or other preprint id) when the entry carries one. */
  eprint?: string;
  /** Registration agency that resolved the DOI, if any. */
  agency?: "crossref" | "datacite";
  /** DOI found by title search when the entry carried none. */
  resolved_doi?: string;
  status: ReferenceStatus;
  note?: string;
}

export interface Citation {
  /** The key cited in the text, for example from a \\cite{...}. */
  ref_id: string;
  /** Section the citation appeared in, when known. */
  section?: string;
  /** Text position of the citation in the draft, when known. */
  offset?: number;
}

export interface Claim {
  id: string;
  sentence: string;
  ref_id?: string;
  status: ClaimStatus;
  draft_version: number;
  /**
   * False while a sentence is drafted by the writing prompts and has not been
   * written into the .tex file yet. record_finding must accept such sentences.
   */
  in_tex: boolean;
}

export interface Evidence {
  claim_id: string;
  ref_id: string;
  /** Which source served the passage, for example openalex, unpaywall, arxiv, pmc, semantic. */
  source_id: string;
  /** Verbatim passage from the fetched text. A quote that is not in the text is rejected. */
  passage: string;
  url: string;
  /** sha256 of the fetched document text the passage came from. */
  text_hash: string;
  verdict: EvidenceVerdict;
  checked_at: string;
  draft_version: number;
  /** Why no passage was found, or what the fetch covered, when that matters. */
  note?: string;
}

export interface Finding {
  persona: string;
  id: string;
  claim_id?: string;
  severity: Severity;
  quote: string;
  issue: string;
  fix: string;
}

export interface PriorWork {
  doi: string;
  title: string;
  year?: number;
  venue?: string;
  overlap_note?: string;
  authors?: string[];
  sources?: string[];
  score?: number;
}

export interface Venue {
  name: string;
  fit?: string;
  /** How the author can publish at zero cost, for example no-APC open access. */
  fee_route?: string;
  deadline_verified?: string;
  openalex_id?: string;
  issn?: string;
  type?: string;
  publisher?: string;
  is_oa?: boolean;
  is_in_doaj?: boolean;
  apc_usd?: number | null;
  homepage_url?: string;
  prior_work_rows?: number;
}

/**
 * Idea-stage check: which idea terms appear in the closest prior works and which appear in none of them. Lexical only, never a novelty score.
 */
export interface IdeaCheck {
  idea_terms: string[];
  covered_terms: string[];
  gap_terms: string[];
  rows_checked: number;
  note: string;
}

export interface AiUse {
  section: string;
  drafted_by: DraftSource;
  verified_count: number;
  unverified_count: number;
}

export interface Reports {
  markdown?: string;
  json?: string;
}

export interface Session {
  id: string;
  title: string;
  idea?: string;
  input: { tex?: string; bib?: string; pdf?: string };
  drafts: Draft[];
  outline: OutlineSection[];
  sections: Section[];
  references: Reference[];
  citations: Citation[];
  claims: Claim[];
  evidence: Evidence[];
  findings: Finding[];
  prior_work: PriorWork[];
  venues: Venue[];
  ai_use: AiUse[];
  reports: Reports;
  idea_check?: IdeaCheck;
}

/**
 * Build an empty session with every collection initialised.
 */
export function createSession(id: string, title = "", idea = ""): Session {
  return {
    id,
    title,
    idea,
    input: {},
    drafts: [],
    outline: [],
    sections: [],
    references: [],
    citations: [],
    claims: [],
    evidence: [],
    findings: [],
    prior_work: [],
    venues: [],
    ai_use: [],
    reports: {},
  };
}

/**
 * Schema for one abstract number that was flagged.
 */
export const MissingNumberSchema = z.object({
  number: z.string(),
  context: z.string(),
}).loose();

/**
 * Schema for the abstract number consistency report stored on a draft.
 */
export const ConsistencyReportSchema = z.object({
  abstract_found: z.boolean(),
  tables_found: z.number(),
  abstract_numbers: z.number(),
  in_tables: z.number(),
  in_body_only: z.number(),
  missing_count: z.number(),
  missing: z.array(MissingNumberSchema),
  notes: z.array(z.string()),
}).loose();

/**
 * Schema for one claim inside a draft snapshot.
 */
export const DraftClaimSnapshotSchema = z.object({
  id: z.string(),
  sentence: z.string(),
  ref_id: z.string().optional(),
  status: z.enum(["supported", "unsupported", "not_verified", "unchecked"]),
}).loose();

/**
 * Schema for the snapshot taken of a draft before the next draft replaced it.
 */
export const DraftSnapshotSchema = z.object({
  claims: z.array(DraftClaimSnapshotSchema),
  reference_ids: z.array(z.string()),
  section_names: z.array(z.string()),
}).loose();

/**
 * Schema for one draft version record. Loose objects tolerate fields added by a newer version.
 */
export const DraftSchema = z.object({
  version: z.number(),
  path: z.string().optional(),
  hash: z.string().optional(),
  created: z.string(),
  source: z.enum(["human", "agent", "mixed"]),
  snapshot: DraftSnapshotSchema.optional(),
  consistency: ConsistencyReportSchema.optional(),
}).loose();

/**
 * Schema for one reference row.
 */
export const ReferenceSchema = z.object({
  id: z.string(),
  raw: z.string(),
  title: z.string().optional(),
  authors: z.array(z.string()).optional(),
  year: z.number().optional(),
  doi: z.string().optional(),
  url: z.string().optional(),
  eprint: z.string().optional(),
  agency: z.enum(["crossref", "datacite"]).optional(),
  resolved_doi: z.string().optional(),
  status: z.enum(["found", "not_found", "retracted", "mismatch", "unchecked"]),
  note: z.string().optional(),
}).loose();

/**
 * Schema for one claim row.
 */
export const ClaimSchema = z.object({
  id: z.string(),
  sentence: z.string(),
  ref_id: z.string().optional(),
  status: z.enum(["supported", "unsupported", "not_verified", "unchecked"]),
  draft_version: z.number(),
  in_tex: z.boolean(),
}).loose();

/**
 * Schema for one evidence row of the ledger.
 */
export const EvidenceSchema = z.object({
  claim_id: z.string(),
  ref_id: z.string(),
  source_id: z.string(),
  passage: z.string(),
  url: z.string(),
  text_hash: z.string(),
  verdict: z.enum(["supported", "unsupported", "not_verified"]),
  checked_at: z.string(),
  draft_version: z.number(),
  note: z.string().optional(),
}).loose();

/**
 * Schema for a saved session file. Used when a session is read back from disk so a corrupt or hand-edited file fails with a clear message instead of crashing a later tool.
 */
export const SessionSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  idea: z.string().optional(),
  input: z.object({
    tex: z.string().optional(),
    bib: z.string().optional(),
    pdf: z.string().optional(),
  }).loose(),
  drafts: z.array(DraftSchema),
  outline: z.array(z.object({ section: z.string(), purpose: z.string() }).loose()),
  sections: z.array(z.object({
    name: z.string(),
    text: z.string(),
    start_offset: z.number().optional(),
    end_offset: z.number().optional(),
  }).loose()),
  references: z.array(ReferenceSchema),
  citations: z.array(z.object({
    ref_id: z.string(),
    section: z.string().optional(),
    offset: z.number().optional(),
  }).loose()),
  claims: z.array(ClaimSchema),
  evidence: z.array(EvidenceSchema),
  findings: z.array(z.object({
    persona: z.string(),
    id: z.string(),
    claim_id: z.string().optional(),
    severity: z.enum(["critical", "major", "minor"]),
    quote: z.string(),
    issue: z.string(),
    fix: z.string(),
  }).loose()),
  prior_work: z.array(z.object({
    doi: z.string(),
    title: z.string(),
    year: z.number().optional(),
    venue: z.string().optional(),
    overlap_note: z.string().optional(),
    authors: z.array(z.string()).optional(),
    sources: z.array(z.string()).optional(),
    score: z.number().optional(),
  }).loose()),
  venues: z.array(z.object({
    name: z.string(),
    fit: z.string().optional(),
    fee_route: z.string().optional(),
    deadline_verified: z.string().optional(),
    openalex_id: z.string().optional(),
    issn: z.string().optional(),
    type: z.string().optional(),
    publisher: z.string().optional(),
    is_oa: z.boolean().optional(),
    is_in_doaj: z.boolean().optional(),
    apc_usd: z.number().nullable().optional(),
    homepage_url: z.string().optional(),
    prior_work_rows: z.number().optional(),
  }).loose()),
  idea_check: z.object({
    idea_terms: z.array(z.string()),
    covered_terms: z.array(z.string()),
    gap_terms: z.array(z.string()),
    rows_checked: z.number(),
    note: z.string(),
  }).loose().optional(),
  ai_use: z.array(z.object({
    section: z.string(),
    drafted_by: z.enum(["human", "agent", "mixed"]),
    verified_count: z.number(),
    unverified_count: z.number(),
  }).loose()),
  reports: z.object({
    markdown: z.string().optional(),
    json: z.string().optional(),
  }).loose(),
}).loose();
