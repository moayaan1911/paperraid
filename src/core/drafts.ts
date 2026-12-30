/**
 * @notice Draft bookkeeping for PaperRaid: snapshots a draft's claims before the next draft replaces them, carries verdicts forward to surviving claims, and diffs two saved draft versions into what got fixed, what newly broke and what is still open.
 * @author moayaan.eth
 */
import type {
  Claim,
  ClaimStatus,
  ConsistencyReport,
  DraftClaimSnapshot,
  DraftSnapshot,
  Session,
} from "../types/session.js";

/** Most claim rows listed in one bucket; the rest are counted in a note. */
export const MAX_CHANGES_LISTED = 25;

/** Most reference keys listed per direction. */
export const MAX_REFERENCE_KEYS_LISTED = 50;

/** One claim that moved between two drafts. */
export interface ClaimChange {
  claim_id: string;
  ref_id?: string;
  sentence: string;
  was: ClaimStatus | "absent";
  now: ClaimStatus | "absent";
}

/** Counts for one compare_drafts run. */
export interface CompareDraftsCounts {
  claims_from: number;
  claims_to: number;
  added: number;
  removed: number;
  common: number;
  fixed: number;
  newly_broken: number;
  still_open: number;
  new_unchecked: number;
}

/** Result of compare_drafts. */
export interface CompareDraftsResult {
  session_id: string;
  from_version: number;
  to_version: number;
  counts: CompareDraftsCounts;
  fixed: ClaimChange[];
  newly_broken: ClaimChange[];
  still_open: ClaimChange[];
  new_unchecked: ClaimChange[];
  references: { added: string[]; removed: string[] };
  consistency: ConsistencyReport | null;
  notes: string[];
}

const FLAGGED: ReadonlySet<ClaimStatus> = new Set<ClaimStatus>(["unsupported", "not_verified"]);

const MAX_SENTENCE_CHARS = 300;

function snapshotClaim(claim: Claim): DraftClaimSnapshot {
  return {
    id: claim.id,
    sentence: claim.sentence,
    ...(claim.ref_id ? { ref_id: claim.ref_id } : {}),
    status: claim.status,
  };
}

/**
 * Save the current claims, reference ids and section names on the latest draft record, before a new draft replaces them. Does nothing on the first draft and when a snapshot already exists.
 *
 * @param session Session whose latest draft is about to be left.
 * @returns True when a snapshot was written.
 */
export function captureDraftSnapshot(session: Session): boolean {
  const last = session.drafts[session.drafts.length - 1];
  if (!last || last.snapshot) return false;
  last.snapshot = {
    claims: session.claims.map(snapshotClaim),
    reference_ids: session.references.map((reference) => reference.id),
    section_names: session.sections.map((section) => section.name),
  };
  return true;
}

/**
 * Copy the verdict of the evidence ledger onto claims that survived into a new draft with the same id (same sentence, same reference). Without this a reloaded draft would reset every verdict to unchecked.
 *
 * @param session Session whose evidence rows are read.
 * @param claims Claims of the new draft, updated in place.
 * @returns How many claims had a verdict carried over.
 */
export function carryVerdictsForward(session: Session, claims: Claim[]): number {
  const byClaim = new Map(session.evidence.map((row) => [row.claim_id, row]));
  let carried = 0;
  for (const claim of claims) {
    const row = byClaim.get(claim.id);
    if (!row) continue;
    claim.status = row.verdict;
    carried += 1;
  }
  return carried;
}

/**
 * Read the claims of one draft version: live session claims for the latest draft, the saved snapshot for an earlier one.
 *
 * @param session Session to read.
 * @param version Draft version.
 * @returns Snapshot shaped view of that draft.
 * @throws Error when the version does not exist or has no snapshot.
 */
function snapshotOfVersion(session: Session, version: number): DraftSnapshot {
  const latest = session.drafts[session.drafts.length - 1];
  if (latest && latest.version === version) {
    return {
      claims: session.claims.map(snapshotClaim),
      reference_ids: session.references.map((reference) => reference.id),
      section_names: session.sections.map((section) => section.name),
    };
  }
  const draft = session.drafts.find((item) => item.version === version);
  if (!draft) {
    throw new Error(
      `draft version ${version} not found: this session has versions 1 to ${latest?.version ?? 0}`,
    );
  }
  if (!draft.snapshot) {
    throw new Error(
      `draft ${version} has no saved claim snapshot: it was left before draft snapshots existed. Reload the paper once so the next draft captures it.`,
    );
  }
  return draft.snapshot;
}

function changeOf(claim: DraftClaimSnapshot, was: ClaimStatus | "absent", now: ClaimStatus | "absent"): ClaimChange {
  const sentence =
    claim.sentence.length > MAX_SENTENCE_CHARS ? `${claim.sentence.slice(0, MAX_SENTENCE_CHARS - 3)}...` : claim.sentence;
  return {
    claim_id: claim.id,
    ...(claim.ref_id ? { ref_id: claim.ref_id } : {}),
    sentence,
    was,
    now,
  };
}

function capped(list: ClaimChange[], label: string, notes: string[]): ClaimChange[] {
  if (list.length <= MAX_CHANGES_LISTED) return list;
  notes.push(`${list.length - MAX_CHANGES_LISTED} more ${label} claims not shown`);
  return list.slice(0, MAX_CHANGES_LISTED);
}

function cappedKeys(keys: string[], label: string, notes: string[]): string[] {
  if (keys.length <= MAX_REFERENCE_KEYS_LISTED) return keys;
  notes.push(`${keys.length - MAX_REFERENCE_KEYS_LISTED} more ${label} references not shown`);
  return keys.slice(0, MAX_REFERENCE_KEYS_LISTED);
}

/**
 * Compare two saved draft versions of a session and report what got fixed, what newly broke, what is still open, and the abstract number consistency check of the newer draft.
 *
 * @param session Session to compare.
 * @param options fromVersion (default: the version before toVersion) and toVersion (default: the latest draft).
 * @returns Counts, the four change lists, the reference delta and the consistency report.
 * @throws Error when the session has no drafts, a version does not exist, or no snapshot was saved for the older version.
 */
export function compareDrafts(
  session: Session,
  options: { fromVersion?: number; toVersion?: number } = {},
): CompareDraftsResult {
  const latest = session.drafts[session.drafts.length - 1];
  if (!latest) throw new Error("no drafts in the session: run load_paper first");

  const toVersion = options.toVersion ?? latest.version;
  const fromVersion = options.fromVersion ?? toVersion - 1;
  if (!Number.isInteger(fromVersion) || !Number.isInteger(toVersion)) {
    throw new Error("from_version and to_version must be whole numbers");
  }
  if (fromVersion === toVersion) {
    throw new Error("from_version and to_version must be different draft versions");
  }
  if (fromVersion > toVersion) {
    throw new Error(`from_version (${fromVersion}) must be lower than to_version (${toVersion})`);
  }
  if (fromVersion < 1) {
    throw new Error("need two drafts to compare: load the paper a second time to save draft 2");
  }
  const known = session.drafts.map((item) => item.version).join(", ");
  if (!session.drafts.some((item) => item.version === fromVersion)) {
    throw new Error(`draft version ${fromVersion} not found: this session has draft versions ${known}`);
  }
  if (!session.drafts.some((item) => item.version === toVersion)) {
    throw new Error(`draft version ${toVersion} not found: this session has draft versions ${known}`);
  }

  const before = snapshotOfVersion(session, fromVersion);
  const after = snapshotOfVersion(session, toVersion);
  const notes: string[] = [];

  const beforeById = new Map(before.claims.map((claim) => [claim.id, claim]));

  // A drafted sentence recorded through record_finding carries an id like c-new-1; once the text lands
  // in the .tex it gets its hashed id. Pair leftover claims on reference key plus sentence text.
  const claimKey = (claim: DraftClaimSnapshot) => `${claim.ref_id ?? ""}\u0000${claim.sentence}`;
  const beforeByKey = new Map<string, DraftClaimSnapshot[]>();
  for (const claim of before.claims) {
    const key = claimKey(claim);
    const queue = beforeByKey.get(key) ?? [];
    queue.push(claim);
    beforeByKey.set(key, queue);
  }
  const pairedBefore = new Map<string, DraftClaimSnapshot>();
  const usedBefore = new Set<string>();
  for (const claim of after.claims) {
    const previous = beforeById.get(claim.id);
    if (!previous) continue;
    pairedBefore.set(claim.id, previous);
    usedBefore.add(previous.id);
  }
  for (const claim of after.claims) {
    if (pairedBefore.has(claim.id)) continue;
    const queue = beforeByKey.get(claimKey(claim));
    while (queue && queue.length > 0) {
      const candidate = queue.shift();
      if (!candidate || usedBefore.has(candidate.id)) continue;
      pairedBefore.set(claim.id, candidate);
      usedBefore.add(candidate.id);
      break;
    }
  }

  const fixed: ClaimChange[] = [];
  const newlyBroken: ClaimChange[] = [];
  const stillOpen: ClaimChange[] = [];
  const newUnchecked: ClaimChange[] = [];
  let added = 0;
  let removed = 0;
  let common = 0;

  for (const claim of after.claims) {
    const previous = pairedBefore.get(claim.id);
    if (!previous) {
      added += 1;
      if (claim.status === "unchecked") newUnchecked.push(changeOf(claim, "absent", "unchecked"));
      else if (FLAGGED.has(claim.status)) newlyBroken.push(changeOf(claim, "absent", claim.status));
      continue;
    }
    common += 1;
    if (claim.status === "supported") {
      if (previous.status !== "supported") fixed.push(changeOf(claim, previous.status, "supported"));
    } else if (FLAGGED.has(claim.status)) {
      if (previous.status === "supported") newlyBroken.push(changeOf(claim, "supported", claim.status));
      else stillOpen.push(changeOf(claim, previous.status, claim.status));
    }
  }

  for (const claim of before.claims) {
    if (usedBefore.has(claim.id)) continue;
    removed += 1;
    if (FLAGGED.has(claim.status)) fixed.push(changeOf(claim, claim.status, "absent"));
  }

  const beforeRefs = new Set(before.reference_ids);
  const afterRefs = new Set(after.reference_ids);
  const referencesAdded = after.reference_ids.filter((id) => !beforeRefs.has(id));
  const referencesRemoved = before.reference_ids.filter((id) => !afterRefs.has(id));

  const toDraft = session.drafts.find((item) => item.version === toVersion);
  const consistency = toDraft?.consistency ?? null;
  if (!consistency) {
    notes.push(`no abstract number report saved for draft ${toVersion}: it was loaded from a PDF or before the check existed`);
  } else if (consistency.missing_count > 0) {
    notes.push(`abstract check: ${consistency.missing_count} number(s) in the abstract appear nowhere in the body or tables`);
  }

  const counts: CompareDraftsCounts = {
    claims_from: before.claims.length,
    claims_to: after.claims.length,
    added,
    removed,
    common,
    fixed: fixed.length,
    newly_broken: newlyBroken.length,
    still_open: stillOpen.length,
    new_unchecked: newUnchecked.length,
  };

  return {
    session_id: session.id,
    from_version: fromVersion,
    to_version: toVersion,
    counts,
    fixed: capped(fixed, "fixed", notes),
    newly_broken: capped(newlyBroken, "newly broken", notes),
    still_open: capped(stillOpen, "still open", notes),
    new_unchecked: capped(newUnchecked, "new unchecked", notes),
    references: {
      added: cappedKeys(referencesAdded, "added", notes),
      removed: cappedKeys(referencesRemoved, "removed", notes),
    },
    consistency,
    notes,
  };
}
