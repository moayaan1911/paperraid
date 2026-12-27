/**
 * @notice The record_finding MCP tool: saves the verdict for a claim and rejects any quote that is not present in the fetched text. It also accepts a sentence that is not in the .tex yet, so a drafted claim can be judged before the file is written.
 * @author moayaan.eth
 */
import { existsSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { recordFinding } from "../core/ledger.js";
import { loadOrCreateSession, saveSession, sessionPath } from "../util/session.js";

const inputSchema = z.object({
  session_id: z.string().min(1).describe("Session id"),
  claim_id: z.string().optional().describe("Claim id from the session. Omit with a sentence to judge a drafted claim that is not in the .tex yet"),
  sentence: z.string().optional().describe("Claim sentence for a new claim (in_tex false)"),
  ref_id: z.string().optional().describe("Reference key for a new claim"),
  verdict: z.enum(["supported", "unsupported", "not_verified"]).describe("Verdict decided by the host agent after reading the fetched passage"),
  quote: z.string().optional().describe("Verbatim quote from the fetched text. Required for supported and unsupported and rejected when it is not in the text"),
  issue: z.string().optional().describe("Short problem statement, saved as a finding row when given"),
  fix: z.string().optional().describe("Suggested fix for the issue"),
  severity: z.enum(["critical", "major", "minor"]).optional().describe("Severity of the finding, defaults to major"),
  persona: z.string().optional().describe("Who raised the finding, defaults to evidence"),
});

const evidenceSchema = z.object({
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

const outputSchema = z.object({
  claim_id: z.string(),
  verdict: z.enum(["supported", "unsupported", "not_verified"]),
  evidence: evidenceSchema.nullable(),
  finding_saved: z.boolean(),
  created_claim: z.boolean(),
}).loose();

/**
 * Register the record_finding tool on the server.
 *
 * @param server MCP server instance.
 */
export function registerRecordFinding(server: McpServer): void {
  server.registerTool(
    "record_finding",
    {
      title: "Record finding",
      description:
        "Save the verdict (supported / unsupported / not verified) for a claim together with the quote that proves it. The quote is rejected unless it appears in the fetched text stored by fetch_evidence, and must be a full phrase, not a single word. A claim that is not in the .tex yet can be recorded by passing its sentence. Never decides a verdict itself: plain code over fetched text only.",
      inputSchema,
      outputSchema,
      annotations: {
        title: "Record finding",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        if (!existsSync(sessionPath(args.session_id))) {
          return {
            isError: true,
            content: [{ type: "text", text: `Unknown session "${args.session_id}". Run load_paper first.` }],
          };
        }
        const session = loadOrCreateSession(args.session_id);
        const result = await recordFinding(session, {
          claim_id: args.claim_id,
          sentence: args.sentence,
          ref_id: args.ref_id,
          verdict: args.verdict,
          quote: args.quote,
          issue: args.issue,
          fix: args.fix,
          severity: args.severity,
          persona: args.persona,
        });
        saveSession(session);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
          structuredContent: result,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: "text", text: `record_finding failed: ${message}` }] };
      }
    },
  );
}
