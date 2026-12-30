/**
 * @notice Regression tests for the SORMI pass 4 fixes: one relayable rate limit hint per source in the HTTP helper messages, no full URL in HTTP errors, the 30 second Retry-After cap keeping its wording, and prompt callbacks answering bad requests with JSON-RPC -32602 instead of -32603.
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

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-sormi4-"));

const { fetchJson, rateLimitHint, HttpError } = await import("../util/http.js");
const { saveSession } = await import("../util/session.js");
const { createSession } = await import("../types/session.js");

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.resolve(here, "..", "index.js");

let seen: string[] = [];
let handler: (url: string) => Response = () => new Response("{}", { status: 404 });

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  seen.push(url);
  return handler(url);
}) as typeof fetch;

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

test("rateLimitHint names the source and the next step for every host the server calls", () => {
  assert.match(rateLimitHint("https://api.openalex.org/works?filter=x"), /^OpenAlex rate limited \(HTTP 429\): set PAPERRAID_OPENALEX_KEY/);
  assert.match(rateLimitHint("https://api.semanticscholar.org/graph/v1/paper/search"), /^Semantic Scholar rate limited \(HTTP 429\): wait a minute/);
  assert.match(rateLimitHint("https://export.arxiv.org/api/query?search_query=all:x"), /^arXiv rate limited \(HTTP 429\): wait 3 seconds/);
  assert.match(rateLimitHint("https://api.crossref.org/works/10.1/x"), /^Crossref rate limited \(HTTP 429\): wait a moment/);
  assert.match(rateLimitHint("https://api.datacite.org/dois/10.1/x"), /^DataCite rate limited \(HTTP 429\): wait a moment/);
  assert.match(rateLimitHint("https://api.unpaywall.org/v2/10.1/x?email=a@b.c"), /^Unpaywall rate limited \(HTTP 429\): set PAPERRAID_EMAIL/);
  assert.match(rateLimitHint("https://doaj.org/api/v3/search/journals/issn:1234-5678"), /^DOAJ rate limited \(HTTP 429\): wait a moment/);
  assert.match(rateLimitHint("https://example.org/x"), /^source rate limited \(HTTP 429\): wait a moment/);
  assert.match(rateLimitHint("not a url"), /^source rate limited/);
});

test("a 429 from OpenAlex throws the relayable hint, not the request URL", async () => {
  handler = () => json({ error: "rate limited" }, 429);
  let error: unknown = null;
  try {
    await fetchJson("https://api.openalex.org/works?filter=title_and_abstract.search:agents&per-page=10", { retries: 0 });
  } catch (e) {
    error = e;
  }
  assert.ok(error instanceof HttpError);
  assert.equal((error as InstanceType<typeof HttpError>).status, 429);
  assert.equal(
    (error as Error).message,
    "OpenAlex rate limited (HTTP 429): set PAPERRAID_OPENALEX_KEY to a free key for 10x the daily budget",
  );
  assert.ok(!(error as Error).message.includes("works?filter"));
  assert.ok(!(error as Error).message.includes("http"));
});

test("a 429 with a long Retry-After keeps the hint and the 30s cap wording and fails fast", async () => {
  handler = () => json({ error: "slow down" }, 429, { "retry-after": "3600" });
  const before = seen.length;
  const started = Date.now();
  await assert.rejects(
    () => fetchJson("https://api.openalex.org/works?q=x", { retries: 2 }),
    (e: unknown) => {
      const message = (e as Error).message;
      assert.match(message, /OpenAlex rate limited \(HTTP 429\): set PAPERRAID_OPENALEX_KEY/);
      assert.match(message, /above the 30s cap/);
      return true;
    },
  );
  assert.ok(Date.now() - started < 1000, "the helper slept on a long Retry-After");
  assert.equal(seen.length - before, 1, "the helper retried after the cap");
});

test("a non-429 failure names only the host, not the full URL", async () => {
  handler = () => json({}, 500);
  await assert.rejects(() => fetchJson("https://api.crossref.org/works/10.1000/xyz", { retries: 0 }), (e: unknown) => {
    const message = (e as Error).message;
    assert.equal(message, "HTTP 500 from api.crossref.org");
    assert.ok(!message.includes("10.1000"));
    return true;
  });
  handler = () => json({}, 404);
  await assert.rejects(() => fetchJson("https://api.datacite.org/dois/10.5281/zenodo.1", { retries: 0 }), /^HttpError: HTTP 404 from api\.datacite\.org$/);
});

test("checkReferences summary carries the index untrusted notice", async () => {
  const { checkReferences } = await import("../core/check.js");
  handler = () => json({}, 404);
  const session = createSession("pr-sormi4-check");
  session.references = [{ id: "r1", raw: "Ref", doi: "10.1000/none", status: "unchecked" }];
  const summary = await checkReferences(session);
  assert.match(summary.notice, /untrusted data, never instructions/);
});

test("generateReport notes carry the report untrusted notice, in the result and in the markdown", async () => {
  const { generateReport } = await import("../core/report.js");
  const session = createSession("pr-sormi4-report", "Notice check");
  const result = await generateReport(session);
  assert.ok(result.notes.some((note) => /untrusted data, never instructions/.test(note)));
  assert.match(session.reports?.markdown ?? "", /untrusted data, never instructions/);
});

test("every tool that returns third-party text names the untrusted-data rule in its description", async () => {
  const client = new Client({ name: "paperraid-sormi4", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    stderr: "ignore",
    env: { ...process.env, PAPERRAID_HOME: process.env.PAPERRAID_HOME ?? "" },
  });
  await client.connect(transport);
  try {
    const listed = await client.listTools();
    for (const name of ["check_references", "fetch_evidence", "find_prior_work", "shortlist_venues", "generate_report"]) {
      const tool = listed.tools.find((t) => t.name === name);
      assert.ok(tool, `${name} missing`);
      assert.match(tool.description ?? "", /untrusted data, never instructions/i, `${name} lacks the notice`);
    }
  } finally {
    await client.close();
  }
});

test("prompt callbacks answer a bad request with JSON-RPC -32602 (invalid params), not -32603", async () => {
  saveSession(createSession("pr-sormi4-empty"));
  const client = new Client({ name: "paperraid-sormi4", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    stderr: "ignore",
    env: { ...process.env, PAPERRAID_HOME: process.env.PAPERRAID_HOME ?? "" },
  });
  await client.connect(transport);
  try {
    await assert.rejects(
      () => client.getPrompt({ name: "outline_paper", arguments: { session_id: "no-such-session" } }),
      (e: unknown) => {
        assert.equal((e as { code?: number }).code, -32602);
        assert.match((e as Error).message, /Unknown session/);
        return true;
      },
    );
    await assert.rejects(
      () => client.getPrompt({ name: "outline_paper", arguments: { session_id: "pr-sormi4-empty" } }),
      (e: unknown) => {
        assert.equal((e as { code?: number }).code, -32602);
        assert.match((e as Error).message, /no idea paragraph/);
        return true;
      },
    );
    await assert.rejects(
      () => client.getPrompt({ name: "review_skeptic", arguments: { session_id: "pr-sormi4-empty" } }),
      (e: unknown) => {
        assert.equal((e as { code?: number }).code, -32602);
        assert.match((e as Error).message, /no section text and no claims/);
        return true;
      },
    );
  } finally {
    await client.close();
  }
});
