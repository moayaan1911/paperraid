/**
 * @notice The load_paper MCP tool: parses .tex + .bib (or a PDF with a references JSON) into a session and reports in-text vs reference list mismatches. File paths are restricted to allowed roots and size capped.
 * @author moayaan.eth
 */
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { loadFromPdf, loadFromTex } from "../core/load.js";

const referenceSchema = z.object({
  id: z.string().min(1).describe("Reference key, for example the BibTeX key or the number in the list"),
  title: z.string().describe("Reference title as it appears in the paper"),
  authors: z.array(z.string()).optional(),
  year: z.number().optional(),
  venue: z.string().optional(),
  doi: z.string().optional(),
  url: z.string().optional(),
});

const inputSchema = z.object({
  tex: z.string().optional().describe("Path to a .tex file inside an allowed root, or the raw LaTeX text. Preferred input."),
  bib: z.string().optional().describe("Path to a .bib file inside an allowed root, or the raw BibTeX text. Omit to parse thebibliography inside the tex."),
  pdf: z.string().optional().describe("Path to a .pdf file inside an allowed root, used only when no .tex source exists."),
  references: z.array(referenceSchema).optional().describe("Reference block as JSON, used with the pdf path"),
  title: z.string().optional().describe("Paper title for the session"),
  session_id: z.string().optional().describe("Existing session id to update. A new session is created when omitted."),
});

const outputSchema = z.object({
  session_id: z.string(),
  draft_version: z.number(),
  sentences: z.number(),
  sections: z.number(),
  references: z.number(),
  in_text_citations: z.number(),
  claims: z.number(),
  cited_not_listed: z.array(z.string()),
  listed_not_cited: z.array(z.string()),
  references_without_identifier: z.number(),
  notes: z.array(z.string()),
}).loose();

/**
 * Register the load_paper tool on the server.
 *
 * @param server MCP server instance.
 */
export function registerLoadPaper(server: McpServer): void {
  server.registerTool(
    "load_paper",
    {
      title: "Load paper",
      description:
        "Load a paper into a session. Reads .tex + .bib (or thebibliography), builds the claim-citation map, saves a draft version, and reports cited-but-not-listed and listed-but-not-cited references. PDF fallback takes a references JSON to check titles against the PDF text. File paths must sit inside the working directory or PAPERRAID_ALLOWED_ROOTS. No network, no keys.",
      inputSchema,
      outputSchema,
      annotations: {
        title: "Load paper",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const hasTex = typeof args.tex === "string" && args.tex.length > 0;
        const hasPdf = typeof args.pdf === "string" && args.pdf.length > 0;
        if (!hasTex && !hasPdf) {
          return {
            isError: true,
            content: [{ type: "text", text: "Provide either tex (path or raw LaTeX) or pdf (path)." }],
          };
        }
        const result = hasTex
          ? loadFromTex({ ...args })
          : await loadFromPdf({ ...args });
        return {
          content: [{ type: "text", text: JSON.stringify(result.summary) }],
          structuredContent: result.summary,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: "text", text: `load_paper failed: ${message}` }] };
      }
    },
  );
}
