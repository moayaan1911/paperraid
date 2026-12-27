/**
 * @notice The fetch_evidence MCP tool: for a cited claim it walks the passage ladder (OpenAlex OA PDF, Unpaywall, arXiv, PMC, Semantic Scholar snippet), stores the fetched document text under its sha256 hash and returns candidate passages with the source URL.
 * @author moayaan.eth
 */
import { existsSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { fetchEvidenceForClaims } from "../core/ledger.js";
import { contactEmail } from "../util/config.js";
import { loadOrCreateSession, saveSession, sessionPath } from "../util/session.js";

const inputSchema = z.object({
  session_id: z.string().min(1).describe("Session id created by load_paper"),
  claim_ids: z.array(z.string()).optional().describe("Only fetch evidence for these claim ids. Omit to cover every claim that has a reference and no evidence row yet"),
  email: z.string().optional().describe("Contact email for Unpaywall. Defaults to PAPERRAID_EMAIL from the environment or a local .env file"),
  include_done: z.boolean().optional().describe("Also re-fetch claims that already have an evidence row"),
});

/**
 * Register the fetch_evidence tool on the server.
 *
 * @param server MCP server instance.
 */
export function registerFetchEvidence(server: McpServer): void {
  server.registerTool(
    "fetch_evidence",
    {
      title: "Fetch evidence",
      description:
        "For each cited claim, fetch the full text behind the reference through the free open access ladder (OpenAlex OA PDF, Unpaywall, arXiv HTML/PDF, PMC XML, Semantic Scholar snippet). Returns candidate verbatim passages, the source URL and the sha256 of the fetched text. A reference with no open access copy comes back as not verified with a reason, never as unsupported.",
      inputSchema,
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
        if (session.claims.length === 0) {
          return {
            isError: true,
            content: [{ type: "text", text: `Session "${args.session_id}" has no claims. Load a paper with citations first.` }],
          };
        }

        const claimIds = args.include_done
          ? session.claims.filter((claim) => !args.claim_ids || args.claim_ids.includes(claim.id)).map((claim) => claim.id)
          : (args.claim_ids ?? []);

        const result = await fetchEvidenceForClaims(session, claimIds, contactEmail(args.email));
        saveSession(session);
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: "text", text: `fetch_evidence failed: ${message}` }] };
      }
    },
  );
}
