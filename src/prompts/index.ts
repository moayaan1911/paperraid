/**
 * @notice Registers the PaperRaid prompts on the MCP server: five writing prompts and five review persona prompts.
 * @author moayaan.eth
 */
import type { McpServer } from "@modelcontextprotocol/server";
import { registerOutlinePaper } from "./outline_paper.js";
import { registerDraftSection } from "./draft_section.js";
import { registerDraftRelatedWork } from "./draft_related_work.js";
import { registerReviseSection } from "./revise_section.js";
import { registerRespondToReviewers } from "./respond_to_reviewers.js";
import { registerReviewPersonas } from "./review_personas.js";

/**
 * Register every writing prompt and review persona prompt on the server.
 *
 * @param server MCP server instance.
 */
export function registerWritingPrompts(server: McpServer): void {
  registerOutlinePaper(server);
  registerDraftSection(server);
  registerDraftRelatedWork(server);
  registerReviseSection(server);
  registerRespondToReviewers(server);
  registerReviewPersonas(server);
}
