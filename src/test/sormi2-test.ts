/**
 * @notice Regression tests for the SORMI pass 2 fixes: per-term length cap, untrusted-data notice in notes, shortened source errors, the Retry-After cap in the HTTP helper, one Semantic Scholar retry, and the optional OpenAlex api_key parameter.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-sormi2-"));

const { findPriorWork, searchTerms, PRIOR_WORK_UNTRUSTED_NOTICE } = await import("../core/prior.js");
const { fetchJson } = await import("../util/http.js");
const { semanticSearchPapers } = await import("../sources/semantic.js");
const { openalexSearchWorks } = await import("../sources/openalex.js");
const { createSession } = await import("../types/session.js");

let seenUrls: string[] = [];
let handler: (url: string, call: number) => Response = () => new Response("{}", { status: 404 });

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  seenUrls.push(url);
  return handler(url, seenUrls.length);
}) as typeof fetch;

const OPENALEX_URL = "api.openalex.org/works?";
const S2_URL = "api.semanticscholar.org/graph/v1/paper/search";
const ARXIV_URL = "export.arxiv.org/api/query";

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function arxivFeed(entries: string): Response {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">\n${entries}\n</feed>`;
  return new Response(xml, { status: 200, headers: { "content-type": "application/xml" } });
}

function arxivEntry(doi: string, title: string): string {
  return `<entry>
    <id>http://arxiv.org/abs/2404.12135v1</id>
    <title>${title}</title>
    <published>2024-04-18T12:35:39Z</published>
    <summary>We present a study.</summary>
    <author><name>Wei Zhang</name></author>
    <arxiv:doi>${doi}</arxiv:doi>
  </entry>`;
}

test("searchTerms drops tokens longer than 40 characters", () => {
  assert.deepEqual(searchTerms("q".repeat(4000)), []);
  const forty = "a".repeat(40);
  assert.deepEqual(searchTerms(`${forty} blockchain ${"b".repeat(41)}`), [forty, "blockchain"]);
});

test("the HTTP helper fails fast when Retry-After is above the cap", async () => {
  handler = () => json({ error: "slow down" }, 429, { "retry-after": "3600" });
  const before = seenUrls.length;
  const started = Date.now();
  await assert.rejects(() => fetchJson("https://openalex.example/works?q=x", { retries: 2 }), /above the 30s cap/);
  assert.ok(Date.now() - started < 1000, "the helper slept on a long Retry-After");
  assert.equal(seenUrls.length - before, 1, "the helper retried after the cap");
});

test("the HTTP helper still retries a small Retry-After", async () => {
  let calls = 0;
  handler = (url) => {
    if (!url.includes("retry-small")) return json({}, 404);
    calls += 1;
    return calls === 1 ? json({}, 429, { "retry-after": "0.05" }) : json({ ok: true });
  };
  const data = await fetchJson<{ ok: boolean }>("https://retry-small.example/x", { retries: 1 });
  assert.equal(calls, 2);
  assert.equal(data.ok, true);
});

test("semanticSearchPapers retries one 429 and then returns hits", async () => {
  let calls = 0;
  handler = (url) => {
    if (!url.includes(S2_URL)) return json({}, 404);
    calls += 1;
    if (calls === 1) return json({}, 429);
    return json({ data: [{ title: "A paper", year: 2025, externalIds: { DOI: "10.1000/s2retry" }, authors: [{ name: "Ada One" }], abstract: "a" }] });
  };
  const hits = await semanticSearchPapers("sormi2 retry query", 5);
  assert.equal(calls, 2);
  assert.equal(hits[0]?.doi, "10.1000/s2retry");
});

test("findPriorWork adds the untrusted notice and shortens a long source error", async () => {
  handler = (url) => {
    if (url.includes(OPENALEX_URL)) {
      return json({
        results: [
          {
            doi: "https://doi.org/10.1000/oa1",
            title: "Agentic payments on blockchain with x402",
            publication_year: 2025,
            cited_by_count: 3,
            primary_location: { source: { display_name: "Journal of Tests" } },
            authorships: [{ author: { display_name: "Ada One" } }],
          },
        ],
      });
    }
    if (url.includes(S2_URL)) return json({ error: "rate limited" }, 429, { "retry-after": "1" });
    if (url.includes(ARXIV_URL)) return arxivFeed(arxivEntry("10.18653/v1/2024.test.2", "Agentic payments on blockchain"));
    return json({}, 404);
  };
  const session = createSession("pr-sormi2-notes", "", "agentic payments on blockchain with x402");
  const summary = await findPriorWork(session);
  assert.ok(summary.notes.includes(PRIOR_WORK_UNTRUSTED_NOTICE));
  const s2 = summary.sources.find((source) => source.name === "semantic_scholar");
  assert.ok(s2?.error, "the S2 failure was not recorded");
  assert.ok((s2?.error ?? "").length <= 160, "the source error was not shortened");
  assert.ok(summary.rows.length >= 1);
});

test("the optional OpenAlex key is sent as api_key and omitted when unset", async () => {
  handler = () => json({ results: [] });
  process.env.PAPERRAID_OPENALEX_KEY = "test-key-123";
  await openalexSearchWorks("keyed sormi2 query", 3);
  const keyed = seenUrls[seenUrls.length - 1] ?? "";
  assert.ok(keyed.includes("api_key=test-key-123"));
  delete process.env.PAPERRAID_OPENALEX_KEY;
  await openalexSearchWorks("unkeyed sormi2 query", 3);
  const unkeyed = seenUrls[seenUrls.length - 1] ?? "";
  assert.ok(!unkeyed.includes("api_key"));
  assert.ok(unkeyed.includes("unkeyed"));
});
