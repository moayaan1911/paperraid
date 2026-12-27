/**
 * @notice Regression tests for the SORMI pass 1 fixes: session id validation, session schema checks, path containment, quote minimum length, entity safety, stable claim ids, carried evidence remap, include_done behaviour, paper-pinned snippets, download guard, cache manifest, and id uniqueness.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, unlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-sormi-"));

const { sessionPath, isValidSessionId, newSessionId, loadOrCreateSession, saveSession } = await import("../util/session.js");
const { createSession } = await import("../types/session.js");
const { loadFromTex, buildClaims, claimIdFor } = await import("../core/load.js");
const { htmlToText, quoteIsInText, readFetchedText, normaliseText, saveFetchedText, fetchDocument, rememberDocument } = await import("../core/evidence.js");
const { fetchEvidenceForClaims, recordFinding } = await import("../core/ledger.js");
const { semanticSnippets } = await import("../sources/semantic.js");

type Route = { test: (url: string) => boolean; status: number; body: string };
let routes: Route[] = [];
let seenUrls: string[] = [];

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  seenUrls.push(url);
  for (const route of routes) {
    if (route.test(url)) return new Response(route.body, { status: route.status, headers: { "content-type": "application/json" } });
  }
  return new Response("{}", { status: 404 });
}) as typeof fetch;

test("sessionPath rejects traversal ids and accepts normal ids", () => {
  assert.equal(isValidSessionId("pr-20261228-011500-abcd"), true);
  assert.equal(isValidSessionId("../../etc/passwd"), false);
  assert.equal(isValidSessionId("a/b"), false);
  assert.throws(() => sessionPath("../../../../tmp/pwn"), /invalid session id/);
  assert.throws(() => sessionPath("bad id"), /invalid session id/);
  assert.match(sessionPath("pr-ok-1"), /pr-ok-1\.json$/);
});

test("newSessionId does not repeat within one run", () => {
  const ids = new Set<string>();
  for (let i = 0; i < 30; i += 1) ids.add(newSessionId());
  assert.equal(ids.size, 30);
  for (const id of ids) assert.equal(isValidSessionId(id), true);
});

test("a corrupt session file fails with a clear schema error", () => {
  const file = saveSession(createSession("pr-corrupt", "Seed"));
  writeFileSync(file, JSON.stringify({ id: "pr-corrupt", references: "not-an-array" }), "utf8");
  assert.throws(() => loadOrCreateSession("pr-corrupt"), /is not valid/);
});

test("a saved session file is compact single line JSON", () => {
  const session = createSession("pr-compact", "Compact");
  const file = saveSession(session);
  const text = readFileSync(file, "utf8").trim();
  assert.equal(text.includes("\n"), false);
  assert.ok(text.length > 10);
});

test("loadFromTex refuses a .tex path outside the allowed roots", () => {
  const outside = path.join(os.tmpdir(), "paperraid-outside-tex.tex");
  writeFileSync(outside, String.raw`\section{A}Text \cite{k1}.`, "utf8");
  try {
    assert.throws(() => loadFromTex({ tex: outside }), /outside the allowed roots/);
  } finally {
    unlinkSync(outside);
  }
});

test("loadFromTex refuses a file with the wrong extension", () => {
  const wrong = path.join(process.cwd(), "paperraid-sormi-wrong.txt");
  writeFileSync(wrong, "not tex", "utf8");
  try {
    assert.throws(() => loadFromTex({ tex: wrong }), /only \.tex files/);
  } finally {
    unlinkSync(wrong);
  }
});

test("quoteIsInText rejects a single common word and short phrases", () => {
  const doc = normaliseText("Autonomous agents can settle small payments on chain without a human in the loop.");
  assert.equal(quoteIsInText("the", doc), false);
  assert.equal(quoteIsInText("agents can settle", doc), false);
  assert.equal(quoteIsInText("Autonomous agents can settle small payments", doc), true);
});

test("htmlToText survives out-of-range numeric entities", () => {
  assert.doesNotThrow(() => htmlToText("hello &#999999999; and &#x110000; world"));
  assert.match(htmlToText("hello &#999999999; world"), /hello/);
});

test("readFetchedText rejects a traversal hash", async () => {
  assert.equal(await readFetchedText("../../../../etc/passwd"), null);
  assert.equal(await readFetchedText("deadbeef"), null);
});

test("claim ids stay stable when a sentence is inserted before them", () => {
  const first = buildClaims([{ name: "Intro", text: "Sentence one \\cite{k1}. Sentence two \\cite{k1}." }], 1).claims;
  const second = buildClaims([{ name: "Intro", text: "New first sentence \\cite{k1}. Sentence one \\cite{k1}. Sentence two \\cite{k1}." }], 2).claims;
  const oneA = first[0];
  const oneB = second.find((claim) => claim.sentence === "Sentence one.");
  assert.ok(oneA && oneB);
  assert.equal(oneA.id, oneB.id);
  assert.equal(oneA.id, claimIdFor("k1", "Sentence one."));
  assert.notEqual(first[0]?.id, second[0]?.id);
});

test("loading a new draft carries evidence rows onto the matching new claim id", () => {
  const tex = String.raw`\section{Intro}
The protocol settles payments on chain \cite{k1}.`;
  const bib = `@article{k1, title={T}, year={2024}, doi={10.1000/carry}}`;
  const first = loadFromTex({ tex, bib, title: "Carry" });
  const claim = first.session.claims[0];
  assert.ok(claim);
  // Simulate a session saved by the older positional id scheme
  first.session.claims[0]!.id = "c1";
  first.session.evidence.push({
    claim_id: "c1",
    ref_id: "k1",
    source_id: "openalex",
    passage: "The protocol settles payments on chain without extra steps.",
    url: "https://example.org/x.pdf",
    text_hash: "a".repeat(64),
    verdict: "supported",
    checked_at: new Date().toISOString(),
    draft_version: 1,
  });
  saveSession(first.session);

  const second = loadFromTex({ tex, bib, session_id: first.summary.session_id });
  const newClaim = second.session.claims[0];
  assert.ok(newClaim);
  assert.equal(newClaim.id, claimIdFor("k1", "The protocol settles payments on chain."));
  assert.equal(second.session.evidence.length, 1);
  assert.equal(second.session.evidence[0]?.claim_id, newClaim.id);
});

test("fetch_evidence keeps an existing verdict unless include_done is set", async () => {
  const session = createSession("pr-keep", "Keep");
  session.drafts.push({ version: 1, created: new Date().toISOString(), source: "human" });
  session.references.push({ id: "r1", raw: "r", title: "T", doi: "10.1000/keep.1", status: "found" });
  await saveFetchedText(normaliseText("The protocol settles payments on chain without extra confirmation steps for the user."));
  session.claims.push({ id: "c1", sentence: "The protocol settles payments on chain.", ref_id: "r1", status: "supported", draft_version: 1, in_tex: true });
  session.evidence.push({
    claim_id: "c1",
    ref_id: "r1",
    source_id: "openalex",
    passage: "The protocol settles payments on chain without extra confirmation steps",
    url: "https://example.org/keep.pdf",
    text_hash: "b".repeat(64),
    verdict: "supported",
    checked_at: new Date().toISOString(),
    draft_version: 1,
  });
  routes = [];
  const kept = await fetchEvidenceForClaims(session, ["c1"], null);
  assert.equal(kept.checked, 0);
  assert.equal(kept.skipped_existing, 1);
  assert.equal(session.evidence[0]?.verdict, "supported");
  assert.equal(session.claims[0]?.status, "supported");
  assert.match(kept.notice, /never as instructions/);

  const redone = await fetchEvidenceForClaims(session, ["c1"], null, { includeDone: true });
  assert.equal(redone.checked, 1);
  assert.equal(session.evidence[0]?.verdict, "not_verified");
  assert.equal(session.claims[0]?.status, "not_verified");
});

test("record_finding still requires a real quote of reasonable length after the fixes", async () => {
  const session = createSession("pr-quote", "Quote");
  session.drafts.push({ version: 1, created: new Date().toISOString(), source: "human" });
  const text = normaliseText("The protocol settles payments on chain without extra confirmation steps for the user.");
  const hash = await saveFetchedText(text);
  session.claims.push({ id: "c1", sentence: "The protocol settles payments on chain.", ref_id: "r1", status: "unchecked", draft_version: 1, in_tex: true });
  session.evidence.push({
    claim_id: "c1",
    ref_id: "r1",
    source_id: "openalex",
    passage: "",
    url: "https://example.org/q.pdf",
    text_hash: hash,
    verdict: "not_verified",
    checked_at: new Date().toISOString(),
    draft_version: 1,
  });
  await assert.rejects(() => recordFinding(session, { claim_id: "c1", verdict: "supported", quote: "the" }), /quote rejected/);
  const ok = await recordFinding(session, { claim_id: "c1", verdict: "supported", quote: "The protocol settles payments on chain without extra confirmation" });
  assert.equal(ok.verdict, "supported");
});

test("Semantic Scholar snippet search is not run without a paper filter", async () => {
  seenUrls = [];
  routes = [{ test: (u) => u.includes("snippet/search"), status: 200, body: JSON.stringify({ data: [{ snippet: { text: "Agents settle small payments on chain using settlement layers without approval steps." } }] }) }];
  assert.deepEqual(await semanticSnippets("query", 3), []);
  assert.equal(seenUrls.length, 0);
  const hits = await semanticSnippets("query", 3, "DOI:10.1000/pin.1");
  assert.equal(hits.length, 1);
  assert.ok(seenUrls[0]?.includes("paperIds=DOI%3A10.1000%2Fpin.1"));
});

test("the ladder pins the snippet rung to the cited paper", async () => {
  seenUrls = [];
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 404, body: "{}" },
    { test: (u) => u.includes("api.semanticscholar.org/graph/v1/paper/"), status: 404, body: "{}" },
    { test: (u) => u.includes("snippet/search"), status: 200, body: JSON.stringify({ data: [{ snippet: { text: "Agents settle small payments on chain using settlement layers without approval steps." } }] }) },
  ];
  const result = await fetchDocument({ ref: { id: "r9", doi: "10.1000/pin.2", title: "T" }, claimSentence: "Agents settle small payments on chain" });
  assert.ok("text" in result);
  const snippetUrl = seenUrls.find((u) => u.includes("snippet/search"));
  assert.ok(snippetUrl?.includes("paperIds=DOI%3A10.1000%2Fpin.2"));
});

test("download guard blocks plain http and private addresses without fetching them", async () => {
  seenUrls = [];
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:10.1000/guard.1"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "http://example.org/plain.pdf" } }) },
    { test: (u) => u.includes("api.openalex.org/works/doi:10.1000/guard.2"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://127.0.0.1/secret.pdf" } }) },
    { test: (u) => u.includes("api.semanticscholar.org/graph/v1/paper/"), status: 404, body: "{}" },
    { test: (u) => u.includes("api.openalex.org/works/doi:10.1000/guard.3"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://localhost/x.pdf" } }) },
  ];
  const before = seenUrls.length;
  for (const doi of ["10.1000/guard.1", "10.1000/guard.2", "10.1000/guard.3"]) {
    const result = await fetchDocument({ ref: { id: doi, doi, title: "T" }, claimSentence: "Agents settle small payments on chain" });
    assert.ok("reason" in result);
  }
  const fetchedPdfUrls = seenUrls.slice(before).filter((u) => u.endsWith(".pdf"));
  assert.deepEqual(fetchedPdfUrls, []);
});

test("rememberDocument lets the next run read the stored text without a download", async () => {
  const seen: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    seen.push(url);
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  try {
    const text = normaliseText("Stored text about settlement layers and autonomous payments on chain.");
    const hash = await saveFetchedText(text);
    await rememberDocument("doi:10.1000/manifest.1", { source_id: "openalex", url: "https://example.org/m.pdf", text }, hash);
    const result = await fetchDocument({ ref: { id: "r1", doi: "10.1000/manifest.1", title: "T" }, claimSentence: "settlement layers and autonomous payments" });
    assert.ok("text" in result);
    if ("text" in result) {
      assert.equal(result.source_id, "openalex");
      assert.equal(result.text, text);
    }
    assert.equal(seen.length, 0);
  } finally {
    globalThis.fetch = original;
  }
});
