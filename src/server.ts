/**
 * @notice PaperRaid server factory. Tools and prompts are registered here by their modules.
 * @author moayaan.eth
 */
import { McpServer } from "@modelcontextprotocol/server";
import { registerLoadPaper } from "./tools/load_paper.js";
import { registerCheckReferences } from "./tools/check_references.js";
import { registerFetchEvidence } from "./tools/fetch_evidence.js";
import { registerRecordFinding } from "./tools/record_finding.js";
import { registerFindPriorWork } from "./tools/find_prior_work.js";
import { registerCompareDrafts } from "./tools/compare_drafts.js";
import { registerShortlistVenues } from "./tools/shortlist_venues.js";
import { registerGenerateReport } from "./tools/generate_report.js";
import { registerWritingPrompts } from "./prompts/index.js";

export const SERVER_NAME = "paperraid";
export const SERVER_VERSION = "1.0.0";

/**
 * Build the MCP server with every tool and prompt registered.
 */
export function createServer(): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  registerLoadPaper(server);
  registerCheckReferences(server);
  registerFetchEvidence(server);
  registerRecordFinding(server);
  registerFindPriorWork(server);
  registerCompareDrafts(server);
  registerShortlistVenues(server);
  registerGenerateReport(server);
  registerWritingPrompts(server);

  return server;
}
