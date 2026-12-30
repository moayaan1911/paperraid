/**
 * @notice revise_section MCP prompt: rewrites one section against the findings on the record and the evidence ledger, pulling flagged claims back to what the fetched passages support.
 * @author moayaan.eth
 */
import { existsSync } from "node:fs";
import { ProtocolError, ProtocolErrorCode, type McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { loadOrCreateSession, sessionPath } from "../util/session.js";
import {
  MAX_SECTION_NAME_CHARS,
  MAX_SECTION_TEXT_CHARS,
  WRITING_RULES,
  cell,
  findSection,
  formatClaimRows,
  formatEvidenceRows,
  formatFindingRows,
  formatPriorWorkRows,
  sessionHeader,
  sessionIdArg,
  truncate,
} from "./common.js";

const argsSchema = z.object({
  session_id: sessionIdArg,
  section: z
    .string()
    .trim()
    .min(1)
    .max(MAX_SECTION_NAME_CHARS)
    .describe("Section name to revise, for example Introduction"),
  text: z
    .string()
    .max(MAX_SECTION_TEXT_CHARS * 5)
    .optional()
    .describe("Section text to revise. Defaults to the section stored in the session under this name"),
});

/**
 * Register the revise_section prompt on the server.
 *
 * @param server MCP server instance.
 */
export function registerReviseSection(server: McpServer): void {
  server.registerPrompt(
    "revise_section",
    {
      title: "Revise a section",
      description:
        "Rewrite one section with the flagged claims pulled back to the evidence ledger. Unsupported claims are weakened or removed, not_verified claims keep [UNVERIFIED], and new citations go through the gate.",
      argsSchema,
    },
    ({ session_id, section, text: givenText }) => {
      if (!existsSync(sessionPath(session_id))) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Unknown session "${session_id}". Run find_prior_work or load_paper first.`);
      }
      const session = loadOrCreateSession(session_id);
      const safeSection = cell(section, MAX_SECTION_NAME_CHARS);
      const stored = findSection(session.sections, section);
      const currentText = (givenText ?? "").trim() || (stored?.text ?? "").trim();
      if (currentText.length === 0) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, 
          `No text to revise for section "${safeSection}" in session "${session_id}": pass the text argument, or load the paper with load_paper first.`,
        );
      }
      const text = [
        `You are PaperRaid's co-writer. Revise the "${safeSection}" section so that every flagged claim is pulled back to what the evidence shows.`,
        "",
        WRITING_RULES,
        "",
        "SESSION",
        sessionHeader(session),
        `section to revise: ${safeSection}`,
        "",
        "CURRENT SECTION TEXT",
        "-----",
        truncate(currentText, MAX_SECTION_TEXT_CHARS),
        "-----",
        "",
        "FINDINGS ON THE RECORD (apply the fix for each row)",
        formatFindingRows(session.findings),
        "",
        "CLAIMS IN THE SESSION",
        formatClaimRows(session.claims),
        "",
        "EVIDENCE LEDGER",
        formatEvidenceRows(session.evidence),
        "",
        "PRIOR WORK (the only source of new citations)",
        formatPriorWorkRows(session.prior_work),
        "",
        "TASK",
        `Rewrite the "${safeSection}" section, keeping the author's voice and argument.`,
        "",
        "- Apply the fix for every finding in the list. When a claim is unsupported, weaken or remove it exactly as the fetched passage allows.",
        "- Claims with verdict not_verified stay in the text but keep [UNVERIFIED] right after the sentence.",
        "- Do not add a claim that the ledger does not support.",
        "- Any new citation comes from the prior-work table, carries its exact DOI in square brackets, and goes through the gate: fetch_evidence for the claim, then record_finding with the verdict and a quote copied verbatim from the fetched text.",
        "- Never invent a reference, a DOI, a number or a quote.",
        "",
        "OUTPUT",
        "1. The revised section text.",
        "2. A change list: | Finding or claim | What changed | (one row per finding and per claim you touched).",
      ].join("\n");

      return {
        description: `Revised ${safeSection} section with flagged claims pulled back`,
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
