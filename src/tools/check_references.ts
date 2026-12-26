/**
 * @notice The check_references MCP tool: resolves each reference of a session on Crossref (DataCite on 404), compares title, year and authors with the entry, flags retractions, and saves the outcome in the session.
 * @author moayaan.eth
 */
import { existsSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { checkReferences } from "../core/check.js";
import { loadOrCreateSession, saveSession, sessionPath } from "../util/session.js";

const inputSchema = z.object({
  session_id: z.string().min(1).describe("Session id created by load_paper"),
  ids: z.array(z.string()).optional().describe("Only check these reference ids, for example the BibTeX keys"),
  recheck: z.boolean().optional().describe("Also re-check references that already have a status"),
});

/**
 * Register the check_references tool on the server.
 *
 * @param server MCP server instance.
 */
export function registerCheckReferences(server: McpServer): void {
  server.registerTool(
    "check_references",
    {
      title: "Check references",
      description:
        "Resolve every reference in the session: Crossref first, DataCite when Crossref answers 404 (Zenodo and arXiv DOIs), or a title search when the entry has no DOI. Compares title, year and authors with the entry and flags retractions. Writes the status back into the session.",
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
        if (session.references.length === 0) {
          return {
            isError: true,
            content: [{ type: "text", text: `Session "${args.session_id}" has no references. Load a paper with a bib or references JSON first.` }],
          };
        }
        const summary = await checkReferences(session, { ids: args.ids, recheck: args.recheck });
        saveSession(session);
        return { content: [{ type: "text", text: JSON.stringify(summary, null, 2) }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: "text", text: `check_references failed: ${message}` }] };
      }
    },
  );
}
