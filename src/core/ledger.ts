/**
 * @notice The evidence ledger loop for PaperRaid: fetch_evidence walks the passage ladder for each claim and stores the fetched text hash plus candidate passages, record_finding accepts a verdict only when the quote really exists in that fetched text.
 * @author moayaan.eth
 */
import type { Evidence, EvidenceVerdict, Session } from "../types/session.js";
import { extractPassages, fetchDocument, quoteIsInText, readFetchedText, saveFetchedText, type FetchMiss, type FetchedDocument } from "./evidence.js";

/**
 * One row of the fetch_evidence response.
 */
export interface FetchEvidenceRow {
  claim_id: string;
  ref_id: string;
  source_id: string;
  url: string;
  text_hash: string;
  candidates: Array<{ score: number; passage: string }>;
  note?: string;
}

/**
 * Summary returned by fetch_evidence.
 */
export interface FetchEvidenceResult {
  session_id: string;
  checked: number;
  fetched: number;
  not_verified: number;
  rows: FetchEvidenceRow[];
}

function currentDraftVersion(session: Session): number {
  return session.drafts.length > 0 ? session.drafts[session.drafts.length - 1].version : 1;
}

function upsertEvidence(session: Session, row: Evidence): void {
  const index = session.evidence.findIndex((item) => item.claim_id === row.claim_id);
  if (index >= 0) session.evidence[index] = row;
  else session.evidence.push(row);
}

/**
 * Run the passage ladder for the selected claims and store one evidence row per claim.
 *
 * @param session Session to update in place.
 * @param claimIds Claim ids to check. Empty means every claim whose reference exists and has no evidence yet.
 * @param email Optional contact email for Unpaywall.
 * @returns Row-per-claim summary.
 */
export async function fetchEvidenceForClaims(session: Session, claimIds: string[], email?: string | null): Promise<FetchEvidenceResult> {
  const version = currentDraftVersion(session);
  const targets = session.claims.filter((claim) => {
    if (claimIds.length > 0) return claimIds.includes(claim.id);
    return Boolean(claim.ref_id) && !session.evidence.some((row) => row.claim_id === claim.id);
  });

  const rows: FetchEvidenceRow[] = [];
  let fetched = 0;
  // Several claims often cite the same reference. Fetch and store its document once per run.
  const documents = new Map<string, FetchedDocument | FetchMiss>();

  for (const claim of targets) {
    const refId = claim.ref_id ?? "";
    const ref = session.references.find((item) => item.id === refId);
    if (!ref) {
      rows.push({
        claim_id: claim.id,
        ref_id: refId,
        source_id: "none",
        url: "",
        text_hash: "",
        candidates: [],
        note: "claim has no matching reference in the session",
      });
      continue;
    }

    let result = documents.get(ref.id);
    if (!result) {
      result = await fetchDocument({ ref, claimSentence: claim.sentence, email });
      documents.set(ref.id, result);
    }
    if ("text" in result) {
      const textHash = await saveFetchedText(result.text);
      const candidates = extractPassages(claim.sentence, result.text, 3);
      const top = candidates[0];
      upsertEvidence(session, {
        claim_id: claim.id,
        ref_id: refId,
        source_id: result.source_id,
        passage: top?.passage ?? "",
        url: result.url,
        text_hash: textHash,
        verdict: "not_verified",
        checked_at: new Date().toISOString(),
        draft_version: version,
        note: top ? undefined : "full text fetched but no sentence scored above the match threshold",
      });
      fetched += 1;
      rows.push({
        claim_id: claim.id,
        ref_id: refId,
        source_id: result.source_id,
        url: result.url,
        text_hash: textHash,
        candidates: candidates.map((candidate) => ({ score: Number(candidate.score.toFixed(3)), passage: candidate.passage })),
      });
    } else {
      upsertEvidence(session, {
        claim_id: claim.id,
        ref_id: refId,
        source_id: "none",
        passage: "",
        url: "",
        text_hash: "",
        verdict: "not_verified",
        checked_at: new Date().toISOString(),
        draft_version: version,
        note: result.reason,
      });
      rows.push({
        claim_id: claim.id,
        ref_id: refId,
        source_id: "none",
        url: "",
        text_hash: "",
        candidates: [],
        note: result.reason,
      });
    }
  }

  return {
    session_id: session.id,
    checked: targets.length,
    fetched,
    not_verified: targets.length - fetched,
    rows,
  };
}

/**
 * Input for record_finding.
 */
export interface RecordFindingInput {
  claim_id?: string;
  sentence?: string;
  ref_id?: string;
  verdict: EvidenceVerdict;
  quote?: string;
  issue?: string;
  fix?: string;
  severity?: "critical" | "major" | "minor";
  persona?: string;
}

/**
 * Result of record_finding.
 */
export interface RecordFindingResult {
  claim_id: string;
  verdict: EvidenceVerdict;
  evidence: Evidence | null;
  finding_saved: boolean;
  created_claim: boolean;
}

/**
 * Save a verdict for a claim, rejecting any quote that is not present in the fetched text.
 *
 * @param session Session to update in place.
 * @param input Claim id or a new sentence, verdict, quote and optional fix.
 * @returns The saved claim id and whether a finding row was written.
 * @throws Error when the quote is missing, no fetched text exists, or the quote is not in the text.
 */
export async function recordFinding(session: Session, input: RecordFindingInput): Promise<RecordFindingResult> {
  const verdict = input.verdict;
  const version = currentDraftVersion(session);

  let claim = input.claim_id ? session.claims.find((item) => item.id === input.claim_id) : undefined;
  let createdClaim = false;

  if (!claim) {
    const sentence = (input.sentence ?? "").trim();
    if (!sentence) {
      throw new Error("record_finding needs a claim_id that exists in the session, or a sentence for a new claim");
    }
    const base = input.claim_id?.trim() || `c-new-${session.claims.length + 1}`;
    let id = base;
    let n = 1;
    while (session.claims.some((item) => item.id === id)) {
      n += 1;
      id = `${base}-${n}`;
    }
    claim = { id, sentence, ref_id: input.ref_id, status: "unchecked", draft_version: version, in_tex: false };
    session.claims.push(claim);
    createdClaim = true;
  }

  const existing = [...session.evidence].reverse().find((row) => row.claim_id === claim.id) ?? null;
  const quote = (input.quote ?? "").trim();

  if (quote && (!existing || !existing.text_hash)) {
    throw new Error("no fetched text for this claim: run fetch_evidence first, a quote cannot be stored without the fetched text it came from");
  }

  if (verdict !== "not_verified") {
    if (!quote) throw new Error(`quote is required for a "${verdict}" verdict`);
    if (!existing || !existing.text_hash) {
      throw new Error("no fetched text for this claim: run fetch_evidence first, a verdict without a fetched passage cannot be recorded");
    }
    const text = await readFetchedText(existing.text_hash);
    if (!text) throw new Error("the fetched text for this claim is missing from the local store: run fetch_evidence again");
    if (!quoteIsInText(quote, text)) {
      throw new Error("quote rejected: it does not appear in the fetched text");
    }
  }

  const note = input.issue?.trim() || existing?.note;
  const row: Evidence = {
    claim_id: claim.id,
    ref_id: claim.ref_id ?? existing?.ref_id ?? "",
    source_id: existing?.source_id ?? "none",
    passage: quote || existing?.passage || "",
    url: existing?.url ?? "",
    text_hash: existing?.text_hash ?? "",
    verdict,
    checked_at: new Date().toISOString(),
    draft_version: version,
    note,
  };
  upsertEvidence(session, row);
  claim.status = verdict;
  claim.draft_version = version;

  let findingSaved = false;
  const issue = input.issue?.trim();
  if (issue) {
    session.findings.push({
      persona: input.persona?.trim() || "evidence",
      id: `f-${session.findings.length + 1}`,
      claim_id: claim.id,
      severity: input.severity ?? "major",
      quote: row.passage,
      issue,
      fix: input.fix?.trim() ?? "",
    });
    findingSaved = true;
  }

  return { claim_id: claim.id, verdict, evidence: row, finding_saved: findingSaved, created_claim: createdClaim };
}
