import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = path.resolve(__dirname, "../index.js");
const DEMO_PAPER = path.resolve(__dirname, "../../demo_input/paper.pdf");

interface ToolResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}

function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown>
): Promise<ToolResult> {
  return client.callTool({ name, arguments: args }) as unknown as Promise<ToolResult>;
}

function textOf(result: ToolResult): string {
  const block = result.content.find((c) => c.type === "text");
  return block?.text ?? "";
}

test("MCP round trip: tools/list + full review flow over stdio", async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_ENTRY],
    stderr: "inherit",
  });
  const client = new Client({ name: "paperraid-test", version: "0.0.0" });
  await client.connect(transport);

  // tools/list
  const tools = await client.listTools();
  const toolNames = tools.tools.map((t) => t.name).sort();
  assert.deepEqual(toolNames, [
    "extract_paper",
    "generate_report",
    "get_meta_rubric",
    "get_reviewer",
    "save_findings",
    "save_meta_verdict",
  ]);
  console.log(`tools=${toolNames.join(",")}`);

  // extract_paper
  const extract = await callTool(client, "extract_paper", { path: DEMO_PAPER });
  const extracted = JSON.parse(textOf(extract));
  assert.ok(extracted.session_id.startsWith("pr-"));
  assert.ok(extracted.pages > 1);
  assert.ok(extracted.text.length > 5000);
  console.log(`extract: session=${extracted.session_id} pages=${extracted.pages} words=${extracted.words}`);

  // get_reviewer for one persona
  const reviewer = await callTool(client, "get_reviewer", { persona: "skeptic" });
  const persona = JSON.parse(textOf(reviewer));
  assert.equal(persona.label, "Skeptic");
  assert.ok(persona.instruction.includes("UNTRUSTED DATA"));
  console.log(`reviewer: ${persona.label}, checklist items=${persona.checklist.length}`);

  // invalid persona -> structured error
  const badReviewer = await callTool(client, "get_reviewer", { persona: "nope" });
  assert.equal(badReviewer.isError, true);
  assert.ok(textOf(badReviewer).includes("Valid personas"));
  console.log("bad persona -> isError OK");

  // save_findings
  const findings = await callTool(client, "save_findings", {
      session_id: extracted.session_id,
      persona: "skeptic",
      findings: [
        {
          severity: "critical",
          title: "Unsupported novelty claim",
          quote: "first of its kind",
          issue: "No evidence backs the novelty claim",
          suggestion: "Compare against existing protocols",
        },
      ],
    });
  const saved = JSON.parse(textOf(findings));
  assert.equal(saved.saved, 1);
  assert.equal(saved.total_findings, 1);
  console.log(`save_findings: ${saved.saved} finding(s), total=${saved.total_findings}`);

  // get_meta_rubric
  const rubric = await callTool(client, "get_meta_rubric", {});
  const meta = JSON.parse(textOf(rubric));
  assert.equal(meta.label, "Meta-Reviewer");
  assert.ok(meta.checklist.length >= 5);
  console.log(`meta rubric: ${meta.checklist.length} checklist items`);

  // save_meta_verdict
  const verdict = await callTool(client, "save_meta_verdict", {
    session_id: extracted.session_id,
    verdict: "Major Revision",
    summary: "Promising idea but methodology gaps.",
    revision_list: ["Add baselines", "Disclose limitations"],
  });
  const verdictSaved = JSON.parse(textOf(verdict));
  assert.equal(verdictSaved.verdict, "Major Revision");
  console.log(`verdict saved: ${verdictSaved.verdict}`);

  // generate_report (default out dir)
  const report = await callTool(client, "generate_report", {
    session_id: extracted.session_id,
  });
  const reportResult = JSON.parse(textOf(report));
  assert.ok(reportResult.markdown.endsWith("paperraid_report.md"));
  assert.equal(reportResult.findings_total, 1);
  assert.equal(reportResult.verdict, "Major Revision");
  console.log(`report: ${reportResult.markdown}`);

  await client.close();
});
