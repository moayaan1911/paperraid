#!/usr/bin/env node
/**
 * @notice PaperRaid MCP server entry point. Copilot for Research Publications. Stdout is the MCP wire, so every log line goes to stderr.
 * @author moayaan.eth
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer, SERVER_NAME, SERVER_VERSION } from "./server.js";
import { cacheDir, pruneOldFiles } from "./util/cache.js";
import { textsDir } from "./core/evidence.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Old cache entries and fetched texts are swept once at startup so the store cannot grow forever.
void Promise.all([pruneOldFiles(cacheDir(), 30 * DAY_MS), pruneOldFiles(textsDir(), 90 * DAY_MS)]).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`paperraid: cache prune failed: ${message}`);
});

try {
  serveStdio(createServer, {
    onerror: (error) => console.error(`paperraid error: ${error.message}`),
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`${SERVER_NAME} failed to start: ${message}`);
  process.exit(1);
}
console.error(`${SERVER_NAME} ${SERVER_VERSION} MCP server running on stdio`);
