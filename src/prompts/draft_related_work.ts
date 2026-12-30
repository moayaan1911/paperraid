/**
 * @notice draft_related_work MCP prompt: writes the related-work section from the session prior-work rows only, with every citation gated through fetch_evidence and record_finding and a closing gap paragraph.
 * @author moayaan.eth
 */
import { existsSync } from "node:fs";
import { ProtocolError, ProtocolErrorCode, type McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { loadOrCreateSession, sessionPath } from "../util/session.js";
import { WRITING_RULES, formatEvidenceRows, formatPriorWorkRows, sessionHeader, sessionIdArg } from "./common.js";

const argsSchema = z.object({
  session_id: sessionIdArg,
});

/**
 * Register the draft_related_work prompt on the server.
 *
 * @param server MCP server instance.
 */
export function registerDraftRelatedWork(server: McpServer): void {
  server.registerPrompt(
    "draft_related_work",
    {
      title: "Draft related work",
      description:
        "Write the related-work section from the session prior-work rows: only real works, exact DOIs, every cited sentence gated, and a closing paragraph stating what none of the works does.",
      argsSchema,
    },
    ({ session_id }) => {
      if (!existsSync(sessionPath(session_id))) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Unknown session "${session_id}". Run find_prior_work or load_paper first.`);
      }
      const session = loadOrCreateSession(session_id);
      if (session.prior_work.length === 0 && session.evidence.length === 0) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, 
          `Session "${session_id}" has no prior-work rows yet: run find_prior_work first, so the related-work section has real works to cite.`,
        );
      }
      const text = [
        "You are PaperRaid's co-writer. Write the Related Work section from the real prior-work rows in this session.",
        "",
        WRITING_RULES,
        "",
        "SESSION",
        sessionHeader(session),
        "",
        "PRIOR WORK (the only works you may cite; the DOIs are live)",
        formatPriorWorkRows(session.prior_work),
        "",
        "EVIDENCE LEDGER",
        formatEvidenceRows(session.evidence),
        "",
        "TASK",
        "Write a Related Work section in 3 to 5 paragraphs, grouped by theme, in the paper's voice.",
        "",
        "- Cite only the works in the prior-work table above. Every citation carries its exact DOI in square brackets right after it, for example: (Author et al., 2026) [10.48550/arxiv.2607.00245].",
        "- Judge no work beyond what its row or a fetched passage shows. Where you have no fetched passage for a sentence, keep the sentence and mark it [UNVERIFIED].",
        "- Every cited sentence passes the gate: fetch_evidence for the claim, read the passage, then record_finding with the verdict and a quote copied verbatim from the fetched text.",
        "- Close with a gap paragraph: what none of the cited works does, taken from their overlap notes and the table. Do not guess.",
        "- Never add a work that is not in the table and never write a DOI from memory.",
        "",
        "OUTPUT",
        "1. The Related Work section text, with [UNVERIFIED] markers where needed.",
        "2. A short table from the record_finding results: | Claim | DOI | Verdict |.",
      ].join("\n");

      return {
        description: "Related-work section from the prior-work rows, citations gated",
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
