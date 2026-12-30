/**
 * @notice Smoke test: the built server starts over stdio, exposes the eight tools and the ten prompts, and the load_paper tool loads a fixture paper.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.resolve(here, "..", "index.js");

const FIXTURE_TEX = String.raw`\section{Intro}
A claim with two cites \cite{smith2024, jones2023}.
A second claim \cite{missing2020}.`;

const FIXTURE_BIB = `@article{smith2024, title={A Real Paper}, author={Smith, Jane}, year={2024}, doi={10.1000/xyz}}
@misc{jones2023, title={A Blog}, author={Jones, Ada}, year={2023}, url={https://example.com}}
@article{unused2022, title={Never Cited}, author={Unused, Uma}, year={2022}, doi={10.1000/unused}}`;

test("server boots, lists load_paper, and the tool loads a fixture paper", async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), "paperraid-stdio-"));
  const client = new Client({ name: "paperraid-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    stderr: "ignore",
    env: { ...process.env, PAPERRAID_HOME: home },
  });

  await client.connect(transport);

  try {
  const tools = await client.listTools();
  const prompts = await client.listPrompts();
  assert.deepEqual(tools.tools.map((t) => t.name).sort(), ["check_references", "compare_drafts", "fetch_evidence", "find_prior_work", "generate_report", "load_paper", "record_finding", "shortlist_venues"]);
  assert.deepEqual(prompts.prompts.map((p) => p.name).sort(), [
    "draft_related_work",
    "draft_section",
    "outline_paper",
    "respond_to_reviewers",
    "review_domain_expert",
    "review_meta_reviewer",
    "review_methodologist",
    "review_reproducibility",
    "review_skeptic",
    "revise_section",
  ]);

  const result = await client.callTool({
    name: "load_paper",
    arguments: { tex: FIXTURE_TEX, bib: FIXTURE_BIB, title: "Fixture", session_id: "pr-test" },
  });
  assert.equal(result.isError ?? false, false);
  const text = result.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
  const summary = JSON.parse(text);
  assert.equal(summary.references, 3);
  assert.equal(summary.in_text_citations, 3);
  assert.deepEqual(summary.cited_not_listed, ["missing2020"]);
  assert.deepEqual(summary.listed_not_cited, ["unused2022"]);
  assert.deepEqual(summary.notes, []);

  const missing = await client.callTool({
    name: "check_references",
    arguments: { session_id: "no-such-session" },
  });
  assert.equal(missing.isError, true);
  } finally {
    await client.close();
  }
});
