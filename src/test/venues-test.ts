/**
 * @notice Unit tests for shortlist_venues: fee route classification, submission venue filter, ISSN and name normalisers, prior-work venue lookup, the term ladder, DOAJ fallbacks, ranking with the zero-cost route first, limit clamping, saved venues, empty results and clean errors, all against mocked fetch responses.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-venues-"));

const {
  shortlistVenues,
  feeRouteFrom,
  isSubmissionVenue,
  VENUE_UNTRUSTED_NOTICE,
  VENUE_DEADLINE_NOTE,
  MAX_VENUE_LIMIT,
  DEFAULT_VENUE_LIMIT,
} = await import("../core/venues.js");
const { normaliseSourceName } = await import("../sources/openalex.js");
type OpenAlexSourceHit = import("../sources/openalex.js").OpenAlexSourceHit;
const { normaliseIssn, doajJournalApc } = await import("../sources/doaj.js");
const { createSession } = await import("../types/session.js");

type Route = { test: (url: string) => boolean; status: number; body: string };

let routes: Route[] = [];
let fetchCount = 0;

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  fetchCount += 1;
  for (const route of routes) {
    if (route.test(url)) {
      return new Response(route.body, { status: route.status, headers: { "content-type": "application/json" } });
    }
  }
  return new Response(JSON.stringify({ message: "no route" }), { status: 404, headers: { "content-type": "application/json" } });
}) as typeof fetch;

const OPENALEX_SOURCES = "api.openalex.org/sources?";
const DOAJ = "doaj.org/api/v3/search/journals/";

function sourcesBody(results: unknown[]): string {
  return JSON.stringify({ results });
}

function doajBody(apc: unknown, waiver?: unknown): string {
  return JSON.stringify({ total: 1, results: [{ bibjson: { title: "J", apc, waiver } }] });
}

function doajEmpty(): string {
  return JSON.stringify({ total: 0, results: [] });
}

function hit(overrides: Partial<OpenAlexSourceHit> = {}): OpenAlexSourceHit {
  return { name: "Journal of Tests", issns: [], topicNames: [], ...overrides };
}

test("feeRouteFrom: preprint, DOAJ zero APC, DOAJ priced with waiver, OpenAlex APC, closed, unknown", () => {
  const preprint = feeRouteFrom(hit({ type: "repository", isPreprintRepository: true, isOa: true }), null);
  assert.equal(preprint.rank, 1);
  assert.match(preprint.text, /preprint repository/);

  const zero = feeRouteFrom(hit({ isInDoaj: true }), { hasApc: false });
  assert.equal(zero.rank, 0);
  assert.match(zero.text, /no APC/);

  const priced = feeRouteFrom(hit({ isInDoaj: true }), { hasApc: true, maxPrice: 1175, currency: "CHF", hasWaiver: true });
  assert.equal(priced.rank, 2);
  assert.match(priced.text, /APC 1175 CHF/);
  assert.match(priced.text, /waiver/);

  const pricedNoCurrency = feeRouteFrom(hit(), { hasApc: true, maxPrice: 500 });
  assert.match(pricedNoCurrency.text, /APC 500 \(DOAJ/);

  const pricedNoPrice = feeRouteFrom(hit(), { hasApc: true });
  assert.match(pricedNoPrice.text, /no price/);

  const openAlexZero = feeRouteFrom(hit({ apcUsd: 0 }), null);
  assert.equal(openAlexZero.rank, 0);
  assert.match(openAlexZero.text, /zero/);

  const openAlexPriced = feeRouteFrom(hit({ apcUsd: 1600 }), null);
  assert.equal(openAlexPriced.rank, 2);
  assert.match(openAlexPriced.text, /APC USD 1600/);

  const openAccessUnknown = feeRouteFrom(hit({ isOa: true, apcUsd: null }), null);
  assert.equal(openAccessUnknown.rank, 2);
  assert.match(openAccessUnknown.text, /charge not listed/);

  const closed = feeRouteFrom(hit({ isOa: false }), null);
  assert.equal(closed.rank, 3);
  assert.match(closed.text, /not open access/);

  const unknown = feeRouteFrom(hit(), null);
  assert.equal(unknown.rank, 3);
});

test("isSubmissionVenue: journal, conference and preprint repository only", () => {
  assert.equal(isSubmissionVenue(hit({ type: "journal" })), true);
  assert.equal(isSubmissionVenue(hit({ type: "conference" })), true);
  assert.equal(isSubmissionVenue(hit({ type: "repository", isPreprintRepository: true })), true);
  assert.equal(isSubmissionVenue(hit({ type: "repository", isPreprintRepository: false })), false);
  assert.equal(isSubmissionVenue(hit({ type: "ebook platform" })), false);
  assert.equal(isSubmissionVenue(hit({ type: "metadata" })), false);
  assert.equal(isSubmissionVenue(hit({})), false);
});

test("normalisers: ISSN and source name", () => {
  assert.equal(normaliseIssn("1234-567X"), "1234-567X");
  assert.equal(normaliseIssn("1234567x"), "1234-567X");
  assert.equal(normaliseIssn("1234 5678"), "1234-5678");
  assert.equal(normaliseIssn("1234-567"), undefined);
  assert.equal(normaliseIssn(""), undefined);

  assert.equal(normaliseSourceName("Journal of Agent & Payments"), "journal of agent and payments");
  assert.equal(normaliseSourceName("  FRONTIERS in Blockchain!! "), "frontiers in blockchain");
  assert.equal(normaliseSourceName("Caf\u00e9 Science"), "cafe science");
});

test("doajJournalApc: parses a record, caches it, returns null on an empty search, tolerates a 404, rejects a 500", async () => {
  routes = [
    { test: (u) => u.includes(DOAJ) && u.includes("issn:1111-2222"), status: 200, body: doajBody({ has_apc: false, url: "https://x" }, { has_waiver: false }) },
    { test: (u) => u.includes(DOAJ) && u.includes("issn:3333-4444"), status: 200, body: doajEmpty() },
    { test: (u) => u.includes(DOAJ) && u.includes("issn:5555-6666"), status: 404, body: "{}" },
    { test: (u) => u.includes(DOAJ) && u.includes("issn:7777-8888"), status: 500, body: "{}" },
  ];
  fetchCount = 0;
  const record = await doajJournalApc("1111-2222");
  assert.equal(record?.hasApc, false);
  assert.equal(record?.hasWaiver, false);
  assert.equal(record?.url, "https://x");

  const cachedBefore = fetchCount;
  const again = await doajJournalApc("1111-2222");
  assert.equal(again?.hasApc, false);
  assert.equal(fetchCount, cachedBefore, "a cached ISSN record must not hit the network again");

  const empty = await doajJournalApc("3333-4444");
  assert.equal(empty, null);
  const missing = await doajJournalApc("5555-6666");
  assert.equal(missing, null);
  assert.equal(await doajJournalApc("not-an-issn"), null);
  await assert.rejects(() => doajJournalApc("7777-8888"), /HTTP 500/);
});

test("shortlistVenues: prior-work venue first with DOAJ zero APC, preprint second, priced third, non-venue skipped", async () => {
  routes = [
    {
      test: (u) => u.includes(OPENALEX_SOURCES) && u.includes("Journal+of+Agent+Payments"),
      status: 200,
      body: sourcesBody([
        {
          id: "https://openalex.org/S1",
          display_name: "Journal of Agent Payments",
          issn_l: "1111-2222",
          issn: ["1111-2222"],
          is_oa: true,
          is_in_doaj: true,
          is_preprint_repository: false,
          apc_usd: null,
          type: "journal",
          works_count: 100,
          cited_by_count: 50,
          host_organization_name: "Society Press",
          topics: [{ display_name: "Blockchain Payments", subfield: { display_name: "Information Systems" }, field: { display_name: "Computer Science" } }],
        },
      ]),
    },
    {
      test: (u) => u.includes(OPENALEX_SOURCES) && u.includes("search=blockchain+payments"),
      status: 200,
      body: sourcesBody([]),
    },
    {
      test: (u) => u.includes(OPENALEX_SOURCES) && u.includes("search=blockchain&"),
      status: 200,
      body: sourcesBody([
        { id: "https://openalex.org/S2", display_name: "Blockchain Letters", type: "journal", is_oa: true, is_in_doaj: false, apc_usd: 1200, issn_l: "2222-3333", cited_by_count: 10, topics: [{ display_name: "Blockchain" }] },
        { id: "https://openalex.org/S3", display_name: "Blockchain Ebook Platform", type: "ebook platform", is_oa: false },
        { id: "https://openalex.org/S4", display_name: "arXiv", type: "repository", is_oa: true, is_preprint_repository: true, cited_by_count: 999 },
      ]),
    },
    { test: (u) => u.includes(DOAJ) && u.includes("issn:1111-2222"), status: 200, body: doajBody({ has_apc: false }) },
    { test: (u) => u.includes(DOAJ) && u.includes("issn:2222-3333"), status: 200, body: doajEmpty() },
  ];

  const session = createSession("pr-venues-a", "Payments on chain", "blockchain payments");
  session.prior_work = [
    { doi: "10.1/a", title: "A", venue: "Journal of Agent Payments" },
    { doi: "10.1/b", title: "B", venue: "Journal of Agent Payments" },
  ];

  const summary = await shortlistVenues(session);
  assert.equal(summary.limit, DEFAULT_VENUE_LIMIT);
  assert.equal(summary.rows.length, 3);
  assert.deepEqual(summary.rows.map((row) => row.name), ["Journal of Agent Payments", "arXiv", "Blockchain Letters"]);
  assert.equal(summary.rows[0]!.prior_work_rows, 2);
  assert.equal(summary.rows[0]!.openalex_id, "https://openalex.org/S1");
  assert.equal(summary.rows[0]!.issn, "1111-2222");
  assert.equal(summary.rows[0]!.publisher, "Society Press");
  assert.match(summary.rows[0]!.fee_route, /no APC/);
  assert.match(summary.rows[0]!.fit, /2 of the prior-work rows/);
  assert.match(summary.rows[0]!.fit, /blockchain, payments/);
  assert.equal(summary.rows[1]!.fee_route.match(/preprint/) !== null, true);
  assert.match(summary.rows[2]!.fee_route, /APC USD 1200/);
  assert.equal(summary.rows[2]!.prior_work_rows, 0);
  assert.ok(summary.notes.includes(VENUE_UNTRUSTED_NOTICE));
  assert.ok(summary.notes.includes(VENUE_DEADLINE_NOTE));
  assert.ok(summary.notes.some((note) => note.includes("skipped 1 OpenAlex sources")));
  assert.ok(summary.notes.some((note) => note.includes("name search query: blockchain")));
  assert.equal(session.venues.length, 3);
  assert.equal(session.venues[0]!.name, "Journal of Agent Payments");
  assert.equal(session.venues[0]!.prior_work_rows, 2);
});

test("shortlistVenues: limit clamps, and zero candidates returns empty rows with a note instead of throwing", async () => {
  const session = createSession("pr-venues-b", "", "quantum entanglement");
  const summary = await shortlistVenues(session, { limit: 99 });
  assert.equal(summary.limit, MAX_VENUE_LIMIT);
  assert.equal(summary.rows.length, 0);
  assert.ok(summary.notes.some((note) => note.includes("no venues found")));
  assert.equal(session.venues.length, 0);

  for (const bad of [0, -3, Number.NaN, 0.5]) {
    const result = await shortlistVenues(session, { limit: bad as number });
    assert.ok(result.rows.length <= MAX_VENUE_LIMIT);
  }
});

test("shortlistVenues: clean errors for an empty session and for a query with no searchable terms", async () => {
  await assert.rejects(() => shortlistVenues(createSession("pr-venues-c")), /no query/);
  await assert.rejects(() => shortlistVenues(createSession("pr-venues-d", "", "a an of the")), /no searchable terms/);
});

test("shortlistVenues: hostile or half-empty source payloads do not crash the shortlist", async () => {
  routes = [
    { test: (u) => u.includes(OPENALEX_SOURCES), status: 200, body: JSON.stringify({ results: [
      null,
      { display_name: "   " },
      { id: "S9", display_name: "Exploit Weekly", type: "journal" },
      { id: "S10", display_name: "Exploit Conf", type: "conference", is_oa: null, apc_usd: null, topics: null, issn: ["9999-0000"], cited_by_count: null },
      { id: "S11", display_name: "Exploit Repo", type: "repository", is_preprint_repository: true },
    ] }) },
    { test: (u) => u.includes(DOAJ), status: 500, body: "{}" },
  ];
  const session = createSession("pr-venues-e", "Exploit payloads", "exploit payload");
  const summary = await shortlistVenues(session, { limit: 5 });
  assert.ok(summary.rows.length >= 2);
  for (const row of summary.rows) {
    assert.equal(typeof row.name, "string");
    assert.ok(row.name.length > 0);
    assert.equal(typeof row.fit, "string");
    assert.equal(typeof row.fee_route, "string");
    assert.ok(row.fee_route.length > 0);
  }
  assert.equal(summary.rows.some((row) => row.name === "   "), false);
  // DOAJ calls failed (500) so the note says the fee route fell back to the OpenAlex fields
  assert.ok(summary.notes.some((note) => note.includes("DOAJ lookup failed")));
});
