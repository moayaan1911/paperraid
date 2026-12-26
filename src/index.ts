#!/usr/bin/env node
/**
 * @notice PaperRaid MCP server entry point. Copilot for Research Publications. Stdout is the MCP wire, so every log line goes to stderr.
 * @author moayaan.eth
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer, SERVER_NAME, SERVER_VERSION } from "./server.js";

void serveStdio(createServer);
console.error(`${SERVER_NAME} ${SERVER_VERSION} MCP server running on stdio`);
