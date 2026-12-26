/**
 * @notice The load_paper MCP tool: parses .tex + .bib (or a PDF with a references JSON) into a session and reports in-text vs reference list mismatches.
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
  tex: z.string().optional().describe("Path to a .tex file, or the raw LaTeX text. Preferred input."),
  bib: z.string().optional().describe("Path to a .bib file, or the raw BibTeX text. Omit to parse thebibliography inside the tex."),
  pdf: z.string().optional().describe("Path to a PDF, used only when no .tex source exists."),
  references: z.array(referenceSchema).optional().describe("Reference block as JSON, used with the pdf path"),
  title: z.string().optional().describe("Paper title for the session"),
  session_id: z.string().optional().describe("Existing session id to update. A new session is created when omitted."),
});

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
        "Load a paper into a session. Reads .tex + .bib (or thebibliography), builds the claim-citation map, saves a draft version, and reports cited-but-not-listed and listed-but-not-cited references. PDF fallback takes a references JSON to check titles against the PDF text. No network, no keys.",
      inputSchema,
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
          content: [{ type: "text", text: JSON.stringify(result.summary, null, 2) }],
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: "text", text: `load_paper failed: ${message}` }] };
      }
    },
  );
}
