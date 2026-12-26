/**
 * @notice PaperRaid server factory. Tools and prompts are registered here by their modules.
 * @author moayaan.eth
 */
import { McpServer } from "@modelcontextprotocol/server";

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

  return server;
}
