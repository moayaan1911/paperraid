/**
 * @notice The compare_drafts MCP tool: compares two saved draft versions of a session and reports what got fixed, what newly broke, what is still open, the reference delta and the abstract number consistency check. Local only, no network.
 * @author moayaan.eth
 */
import { existsSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { compareDrafts } from "../core/drafts.js";
import { loadOrCreateSession, sessionPath } from "../util/session.js";

const statusOrAbsent = z.enum(["supported", "unsupported", "not_verified", "unchecked", "absent"]);

const changeSchema = z.object({
  claim_id: z.string(),
  ref_id: z.string().optional(),
  sentence: z.string(),
  was: statusOrAbsent,
  now: statusOrAbsent,
}).loose();

const consistencySchema = z.object({
  abstract_found: z.boolean(),
  tables_found: z.number(),
  abstract_numbers: z.number(),
  in_tables: z.number(),
  in_body_only: z.number(),
  missing_count: z.number(),
  missing: z.array(z.object({ number: z.string(), context: z.string() }).loose()),
  notes: z.array(z.string()),
}).loose();

const inputSchema = z.object({
  session_id: z.string().min(1).describe("Session id"),
  from_version: z.number().int().min(1).optional().describe("Older draft version. Defaults to the version before to_version"),
  to_version: z.number().int().min(1).optional().describe("Newer draft version. Defaults to the latest draft"),
});

const outputSchema = z.object({
  session_id: z.string(),
  from_version: z.number(),
  to_version: z.number(),
  counts: z.object({
    claims_from: z.number(),
    claims_to: z.number(),
    added: z.number(),
    removed: z.number(),
    common: z.number(),
    fixed: z.number(),
    newly_broken: z.number(),
    still_open: z.number(),
    new_unchecked: z.number(),
  }).loose(),
  fixed: z.array(changeSchema),
  newly_broken: z.array(changeSchema),
  still_open: z.array(changeSchema),
  new_unchecked: z.array(changeSchema),
  references: z.object({
    added: z.array(z.string()),
    removed: z.array(z.string()),
  }).loose(),
  consistency: consistencySchema.nullable(),
  notes: z.array(z.string()),
}).loose();

/**
 * Register the compare_drafts tool on the server.
 *
 * @param server MCP server instance.
 */
export function registerCompareDrafts(server: McpServer): void {
  server.registerTool(
    "compare_drafts",
    {
      title: "Compare drafts",
      description:
        "Compare two saved draft versions of a session. Reports what got fixed (a flagged claim is now supported, or the flagged sentence was removed), what newly broke (a supported claim is now flagged, or a new claim is flagged), what is still open, new claims with no verdict yet, references added or removed, and the abstract number check (numbers printed in the abstract that appear nowhere in the body or tables). Claims are matched by claim id, then by reference key plus sentence text, so a drafted sentence keeps its row once it lands in the .tex. Local, deterministic, no network.",
      inputSchema,
      outputSchema,
      annotations: {
        title: "Compare drafts",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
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
        const result = compareDrafts(session, {
          fromVersion: args.from_version,
          toVersion: args.to_version,
        });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
          structuredContent: result,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: "text", text: `compare_drafts failed: ${message}` }] };
      }
    },
  );
}
