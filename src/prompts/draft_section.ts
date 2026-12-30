/**
 * @notice draft_section MCP prompt: drafts one named paper section from the session and walks every cited sentence through fetch_evidence and record_finding, marking [UNVERIFIED] where no passage was found.
 * @author moayaan.eth
 */
import { existsSync } from "node:fs";
import { ProtocolError, ProtocolErrorCode, type McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { loadOrCreateSession, sessionPath } from "../util/session.js";
import {
  MAX_SECTION_NAME_CHARS,
  WRITING_RULES,
  cell,
  findOutlinePurpose,
  formatClaimRows,
  formatEvidenceRows,
  formatPriorWorkRows,
  sessionHeader,
  sessionIdArg,
} from "./common.js";

const argsSchema = z.object({
  session_id: sessionIdArg,
  section: z
    .string()
    .trim()
    .min(1)
    .max(MAX_SECTION_NAME_CHARS)
    .describe("Section name to draft, for example Introduction"),
});

/**
 * Register the draft_section prompt on the server.
 *
 * @param server MCP server instance.
 */
export function registerDraftSection(server: McpServer): void {
  server.registerPrompt(
    "draft_section",
    {
      title: "Draft a section",
      description:
        "Draft one named section as prose. Every cited sentence goes through fetch_evidence then record_finding with a verbatim quote; no passage means the sentence keeps an [UNVERIFIED] mark.",
      argsSchema,
    },
    ({ session_id, section }) => {
      if (!existsSync(sessionPath(session_id))) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Unknown session "${session_id}". Run find_prior_work or load_paper first.`);
      }
      const session = loadOrCreateSession(session_id);
      const safeSection = cell(section, MAX_SECTION_NAME_CHARS);
      const purpose = findOutlinePurpose(session, section);
      const text = [
        `You are PaperRaid's co-writer. Write the "${safeSection}" section of the paper, and gate every cited sentence.`,
        "",
        WRITING_RULES,
        "",
        "SESSION",
        sessionHeader(session),
        `section to draft: ${safeSection}`,
        purpose ? `outline purpose for this section: ${cell(purpose, 200)}` : "outline purpose for this section: (no matching outline row in the session)",
        "",
        "PRIOR WORK (cite only from this table; the DOIs are live)",
        formatPriorWorkRows(session.prior_work),
        "",
        "CLAIMS ALREADY IN THE SESSION",
        formatClaimRows(session.claims),
        "",
        "EVIDENCE LEDGER",
        formatEvidenceRows(session.evidence),
        "",
        "TASK",
        `Write the "${safeSection}" section as continuous prose in the paper's voice (third person, no meta commentary, no bullet lists).`,
        "",
        "- Cite only works from the prior-work table. Attach the DOI in square brackets right after the citation, using the exact DOI string, for example: (Author et al., 2026) [10.48550/arxiv.2607.00245].",
        "- Every sentence that cites a work must pass the gate: run fetch_evidence for the claim, read the candidate passage it returns, then run record_finding with the verdict and a quote copied verbatim from the fetched text.",
        "- No supporting passage: keep the sentence and put [UNVERIFIED] right after it, with verdict not_verified.",
        "- If the passage contradicts the sentence, rewrite the sentence to match the passage instead of shipping it.",
        "- Sentences without a citation need no gate entry.",
        "",
        "GATE ORDER FOR THIS TURN",
        "1. List each cited sentence as a claim: sentence plus the ref id (the prior-work DOI).",
        "2. Call fetch_evidence for those claims.",
        "3. Read the passages, decide supported / unsupported / not_verified yourself, and call record_finding for each claim.",
        "4. Only then return the section text.",
        "",
        'If fetch_evidence answers that a claim has no matching reference in the session, the session is still at idea stage: write the section, tell the author to put it into a .tex + .bib and run load_paper, then run the gate on the new claims.',
        "",
        "OUTPUT",
        "1. The section text, with [UNVERIFIED] markers where a sentence had no passage.",
        "2. A short table from the record_finding results: | Claim | DOI | Verdict | (one row per cited sentence).",
      ].join("\n");

      return {
        description: `Draft the ${safeSection} section with the evidence gate on every cited sentence`,
        messages: [
          {
            role: "user" as const,
            content: { type: "text" as const, text },
          },
        ],
      };
    },
  );
}
