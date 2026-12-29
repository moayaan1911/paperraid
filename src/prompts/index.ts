/**
 * @notice Registers the five PaperRaid writing prompts on the MCP server.
 * @author moayaan.eth
 */
import type { McpServer } from "@modelcontextprotocol/server";
import { registerOutlinePaper } from "./outline_paper.js";
import { registerDraftSection } from "./draft_section.js";
import { registerDraftRelatedWork } from "./draft_related_work.js";
import { registerReviseSection } from "./revise_section.js";
import { registerRespondToReviewers } from "./respond_to_reviewers.js";

/**
 * Register every writing prompt on the server.
 *
 * @param server MCP server instance.
 */
export function registerWritingPrompts(server: McpServer): void {
  registerOutlinePaper(server);
  registerDraftSection(server);
  registerDraftRelatedWork(server);
  registerReviseSection(server);
  registerRespondToReviewers(server);
}
