/**
 * @notice Smoke test: the built server starts, speaks MCP over stdio, and exposes no tools or prompts yet (they arrive in later steps).
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.resolve(here, "..", "index.js");

test("server boots and lists no tools or prompts yet", async () => {
  const client = new Client({ name: "paperraid-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    stderr: "ignore",
  });

  await client.connect(transport);

  const tools = await client.listTools();
  const prompts = await client.listPrompts();

  assert.equal(tools.tools.length, 0);
  assert.equal(prompts.prompts.length, 0);

  await client.close();
});
