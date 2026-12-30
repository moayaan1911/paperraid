/**
 * @notice outline_paper MCP prompt: turns the session idea paragraph and prior-work rows into a section-by-section outline and names the claims that must be gated before drafting.
 * @author moayaan.eth
 */
import { existsSync } from "node:fs";
import { ProtocolError, ProtocolErrorCode, type McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { loadOrCreateSession, sessionPath } from "../util/session.js";
import { WRITING_RULES, formatPriorWorkRows, sessionHeader, sessionIdArg } from "./common.js";

const argsSchema = z.object({
  session_id: sessionIdArg,
});

/**
 * Register the outline_paper prompt on the server.
 *
 * @param server MCP server instance.
 */
export function registerOutlinePaper(server: McpServer): void {
  server.registerPrompt(
    "outline_paper",
    {
      title: "Outline paper",
      description:
        "Plan a paper section by section from the session idea paragraph and the prior-work rows find_prior_work returned. Names the gap and the claims that will need a fetched passage.",
      argsSchema,
    },
    ({ session_id }) => {
      if (!existsSync(sessionPath(session_id))) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Unknown session "${session_id}". Run find_prior_work or load_paper first.`);
      }
      const session = loadOrCreateSession(session_id);
      if (!session.idea?.trim() && !session.title?.trim()) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Session "${session_id}" has no idea paragraph yet. Run find_prior_work with the idea first.`);
      }
      const text = [
        "You are PaperRaid's co-writer. This turn produces the paper outline only, no prose.",
        "",
        WRITING_RULES,
        "",
        "SESSION",
        sessionHeader(session),
        "",
        "PRIOR WORK (real works returned by find_prior_work for this idea; the DOIs are live)",
        formatPriorWorkRows(session.prior_work),
        "",
        "TASK",
        "Plan a paper that grows out of the idea paragraph and the prior work above.",
        "",
        "Return one markdown table, one row per section in reading order, with exactly these columns:",
        "| Section | What this section must prove | Prior-work DOIs worth citing | Evidence this needs |",
        "",
        "Cover what a reviewer expects: Introduction, Background or Problem Setting, Related Work, Method or Framework, Evaluation or Analysis, Results, Discussion, Threats to Validity, Conclusion. Merge or drop rows that do not fit. Keep 6 to 9 rows.",
        "",
        "Rules for the rows:",
        "- What this section must prove: one sentence that names the claim a reviewer will test.",
        "- Prior-work DOIs: copied exactly from the prior-work table above, comma separated. No DOI that is not in the table.",
        "- Evidence this needs: what a fetched passage or a measurement would have to show for the claim to stand.",
        "",
        "After the table add exactly two lines:",
        "Gap: what no work in the prior-work table does yet. Use the overlap notes; do not guess.",
        "Claims to gate: 2 to 4 sentences from this outline that must go through fetch_evidence and record_finding before they can appear in a draft.",
      ].join("\n");

      return {
        description: "Section-by-section outline from the idea paragraph and prior-work rows",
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
