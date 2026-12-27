/**
 * @notice Session model for PaperRaid. One JSON session file per paper under ~/.paperraid/sessions/<id>.json. Every tool reads and writes the same session so the loop survives across agent turns.
 * @author moayaan.eth
 */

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

export interface Draft {
  version: number;
  path?: string;
  hash?: string;
  created: string;
  source: DraftSource;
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
}

export interface Venue {
  name: string;
  fit?: string;
  /** How the author can publish at zero cost, for example no-APC open access. */
  fee_route?: string;
  deadline_verified?: string;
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
