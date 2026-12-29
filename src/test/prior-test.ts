/**
 * @notice Unit tests for find_prior_work: query terms, arXiv feed parsing, OpenAlex abstract rebuild, three-source merge and dedupe, ranking, per-source failure isolation, cache reuse, limit clamping and fuzz payloads, all against mocked fetch responses.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-prior-"));

const { findPriorWork, searchTerms, normaliseTitleKey, arxivSearchQuery } = await import("../core/prior.js");
const { parseArxivFeed } = await import("../sources/arxiv.js");
const { abstractFromInvertedIndex } = await import("../sources/openalex.js");
const { createSession } = await import("../types/session.js");

type Route = { test: (url: string) => boolean; status: number; body: string };

let routes: Route[] = [];
let fetchCount = 0;

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  fetchCount += 1;
  for (const route of routes) {
    if (route.test(url)) {
      return new Response(route.body, {
        status: route.status,
        headers: { "content-type": route.body.startsWith("<") ? "application/xml" : "application/json" },
      });
    }
  }
  return new Response(JSON.stringify({ message: "no route" }), { status: 404, headers: { "content-type": "application/json" } });
}) as typeof fetch;

const OPENALEX_URL = "api.openalex.org/works?";
const S2_URL = "api.semanticscholar.org/graph/v1/paper/search";
const ARXIV_URL = "export.arxiv.org/api/query";

const IDEA_A = "agentic payments on blockchain with x402";

function oaBody(results: unknown[]): string {
  return JSON.stringify({ results });
}

function s2Body(data: unknown[]): string {
  return JSON.stringify({ total: data.length, data });
}

function arxivFeed(entries: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">\n${entries}\n</feed>`;
}

function emptyRoutes(): Route[] {
  return [
    { test: (u: string) => u.includes(OPENALEX_URL), status: 200, body: oaBody([]) },
    { test: (u: string) => u.includes(S2_URL), status: 200, body: s2Body([]) },
    { test: (u: string) => u.includes(ARXIV_URL), status: 200, body: arxivFeed("") },
  ];
}

test("searchTerms keeps content words in order and drops stopwords and short tokens", () => {
  assert.deepEqual(searchTerms("The agentic payments on a blockchain: x402 protocol for AI agents"), [
    "agentic",
    "payments",
    "blockchain",
    "x402",
    "protocol",
    "agents",
  ]);
  assert.deepEqual(searchTerms("a an the of"), []);
  const long = "alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec romeo sierra tango";
  const terms = searchTerms(long);
  assert.equal(terms.length, 12);
  assert.equal(terms[11], "lima");
});

test("normaliseTitleKey lowercases and strips punctuation", () => {
  assert.equal(normaliseTitleKey("  Agentic: Payments & Blockchain! "), "agentic payments blockchain");
});

test("arxivSearchQuery joins the first five terms with AND", () => {
  const terms = ["agentic", "payments", "blockchain", "x402", "protocol", "agents", "extra"];
  assert.equal(arxivSearchQuery(terms), "all:agentic AND all:payments AND all:blockchain AND all:x402 AND all:protocol");
  assert.equal(arxivSearchQuery(["only"]), "all:only");
});

test("abstractFromInvertedIndex rebuilds words in position order", () => {
  assert.equal(abstractFromInvertedIndex({ study: [1], we: [0], results: [2] }), "we study results");
  assert.equal(abstractFromInvertedIndex(null), undefined);
  assert.equal(abstractFromInvertedIndex({}), undefined);
});

test("parseArxivFeed reads entries and decodes entities", () => {
  const xml = arxivFeed(`
    <entry>
      <id>http://arxiv.org/abs/2404.12135v3</id>
      <title>Agentic &amp; blockchain payments</title>
      <published>2024-04-18T12:35:39Z</published>
      <summary>We present a study.</summary>
      <author><name>Wei Zhang</name></author>
      <author><name>Hongcheng Guo</name></author>
      <arxiv:doi>10.18653/v1/2024.test.1</arxiv:doi>
    </entry>
    <entry>
      <id>http://arxiv.org/abs/9999.00001v1</id>
      <title>No DOI here</title>
      <published>2023-01-02T00:00:00Z</published>
      <summary>Short.</summary>
      <author><name>Ada One</name></author>
    </entry>`);
  const hits = parseArxivFeed(xml);
  assert.equal(hits.length, 2);
  assert.equal(hits[0]?.arxivId, "2404.12135");
  assert.equal(hits[0]?.title, "Agentic & blockchain payments");
  assert.equal(hits[0]?.year, 2024);
  assert.deepEqual(hits[0]?.authors, ["Wei Zhang", "Hongcheng Guo"]);
  assert.equal(hits[0]?.doi, "10.18653/v1/2024.test.1");
  assert.equal(hits[0]?.abstract, "We present a study.");
  assert.equal(hits[1]?.doi, undefined);
  assert.deepEqual(parseArxivFeed("<feed></feed>"), []);
});

test("findPriorWork merges three sources, dedupes by DOI and title, and ranks by shared terms", async () => {
  routes = [
    {
      test: (u) => u.includes(OPENALEX_URL),
      status: 200,
      body: oaBody([
        {
          doi: "https://doi.org/10.1000/shared",
          title: "Agentic payments on blockchain with x402",
          publication_year: 2025,
          cited_by_count: 12,
          primary_location: { source: { display_name: "Journal of Tests" } },
          authorships: [{ author: { display_name: "Ada One" } }, { author: { display_name: "Bob Two" } }],
          abstract_inverted_index: { we: [0], study: [1] },
        },
        { doi: null, title: "A record with no DOI", publication_year: 2020, cited_by_count: 1, primary_location: null, authorships: [] },
      ]),
    },
    {
      test: (u) => u.includes(S2_URL),
      status: 200,
      body: s2Body([
        {
          title: "Agentic Payments on Blockchain with X402",
          year: 2025,
          venue: "Other venue",
          externalIds: { DOI: "10.1000/shared" },
          authors: [{ name: "Cara Three" }],
          abstract: "same work",
        },
        {
          title: "Blockchain agent payments survey",
          year: 2024,
          venue: "",
          externalIds: { DOI: "10.2000/s2only" },
          authors: [{ name: "Dana Four" }],
          abstract: "survey of payments on chain",
        },
      ]),
    },
    {
      test: (u) => u.includes(ARXIV_URL),
      status: 200,
      body: arxivFeed(`
        <entry>
          <id>http://arxiv.org/abs/2404.12135v3</id>
          <title>Agentic blockchain payments: an arXiv paper</title>
          <published>2024-04-18T12:35:39Z</published>
          <summary>We present a study.</summary>
          <author><name>Wei Zhang</name></author>
        </entry>`),
    },
  ];

  const session = createSession("pr-prior-merge");
  session.idea = IDEA_A;
  const summary = await findPriorWork(session, { limit: 3 });

  assert.equal(summary.saved, 3);
  assert.equal(summary.rows.length, 3);
  assert.equal(summary.query, "agentic payments blockchain x402");
  const first = summary.rows[0];
  const second = summary.rows[1];
  const third = summary.rows[2];
  assert.ok(first && second && third);

  assert.equal(first.doi, "10.1000/shared");
  assert.deepEqual(first.sources.slice().sort(), ["openalex", "semantic_scholar"]);
  assert.equal(first.year, 2025);
  assert.equal(first.venue, "Journal of Tests");
  assert.match(first.overlap_note, /shares 4 of 4 idea terms/);
  assert.match(first.overlap_note, /cited 12 times/);
  assert.equal(second.doi, "10.48550/arxiv.2404.12135");
  assert.deepEqual(second.sources, ["arxiv"]);
  assert.equal(second.score, 3);
  assert.equal(third.doi, "10.2000/s2only");
  assert.equal(third.score, 2);

  assert.equal(session.prior_work.length, 3);
  assert.equal(session.prior_work[0]?.doi, "10.1000/shared");
  assert.ok(summary.notes.some((note) => note.includes("no DOI")));
  assert.equal(summary.sources.find((stat) => stat.name === "openalex")?.hits, 2);
  assert.ok(first.authors?.includes("Ada One"));
});

test("cache: repeating the same search does not call the network again", async () => {
  const before = fetchCount;
  const session = createSession("pr-prior-cache");
  session.idea = IDEA_A;
  const summary = await findPriorWork(session, { limit: 3 });
  assert.equal(summary.saved, 3);
  assert.equal(fetchCount, before);
});

test("a source with zero hits on the full query falls back to fewer terms", async () => {
  routes = [
    { test: (u) => u.includes(OPENALEX_URL) && u.includes("alpha+beta+gamma+delta"), status: 200, body: oaBody([]) },
    {
      test: (u) => u.includes(OPENALEX_URL) && u.includes("alpha+beta"),
      status: 200,
      body: oaBody([
        {
          doi: "https://doi.org/10.6000/fallback",
          title: "Alpha beta study",
          publication_year: 2024,
          cited_by_count: 0,
          primary_location: null,
          authorships: [],
        },
      ]),
    },
    { test: (u) => u.includes(S2_URL), status: 200, body: s2Body([]) },
    { test: (u) => u.includes(ARXIV_URL), status: 200, body: arxivFeed("") },
  ];
  const session = createSession("pr-prior-ladder");
  session.idea = "alpha beta gamma delta";
  const summary = await findPriorWork(session, { limit: 3 });

  assert.equal(summary.saved, 1);
  assert.equal(summary.rows[0]?.doi, "10.6000/fallback");
  const openalex = summary.sources.find((stat) => stat.name === "openalex");
  assert.equal(openalex?.hits, 1);
  assert.equal(openalex?.query, "alpha beta");
});

test("same title from two sources with different DOIs merges into one row", async () => {
  routes = [
    {
      test: (u) => u.includes(OPENALEX_URL),
      status: 200,
      body: oaBody([
        {
          doi: "https://doi.org/10.4000/preprint",
          title: "Graph neural network robustness under attack",
          publication_year: 2024,
          cited_by_count: 3,
          primary_location: { source: { display_name: "Graph Venue" } },
          authorships: [],
        },
      ]),
    },
    {
      test: (u) => u.includes(S2_URL),
      status: 200,
      body: s2Body([
        {
          title: "Graph Neural Network Robustness Under Attack",
          year: 2024,
          venue: "Other",
          externalIds: { DOI: "10.4000/published" },
          authors: [],
          abstract: "graph neural network robustness study",
        },
      ]),
    },
    { test: (u) => u.includes(ARXIV_URL), status: 200, body: arxivFeed("") },
  ];

  const session = createSession("pr-prior-titlemerge");
  session.idea = "graph neural network robustness";
  const summary = await findPriorWork(session, { limit: 5 });
  assert.equal(summary.saved, 1);
  assert.equal(summary.rows[0]?.doi, "10.4000/preprint");
  assert.deepEqual(summary.rows[0]?.sources.slice().sort(), ["openalex", "semantic_scholar"]);
});

test("a rate limited source is reported while the other two still answer", async () => {
  routes = [
    {
      test: (u) => u.includes(OPENALEX_URL),
      status: 200,
      body: oaBody([
        {
          doi: "https://doi.org/10.3000/quantum1",
          title: "Quantum error correcting codes for beginners",
          publication_year: 2023,
          cited_by_count: 5,
          primary_location: { source: { display_name: "Q Venue" } },
          authorships: [],
        },
      ]),
    },
    { test: (u) => u.includes(S2_URL), status: 429, body: JSON.stringify({ message: "Too Many Requests", code: "429" }) },
    {
      test: (u) => u.includes(ARXIV_URL),
      status: 200,
      body: arxivFeed(`
        <entry>
          <id>http://arxiv.org/abs/2301.00001v1</id>
          <title>Quantum error correction codes review</title>
          <published>2023-01-01T00:00:00Z</published>
          <summary>Review.</summary>
          <author><name>Ed Five</name></author>
        </entry>`),
    },
  ];

  const session = createSession("pr-prior-partial");
  session.idea = "quantum error correcting codes";
  const summary = await findPriorWork(session, { limit: 5 });

  const s2 = summary.sources.find((stat) => stat.name === "semantic_scholar");
  assert.ok(s2?.error);
  assert.match(s2?.error ?? "", /429/);
  assert.equal(summary.saved, 2);
  assert.ok(summary.notes.some((note) => note.includes("semantic_scholar unavailable")));
});

test("when every source fails findPriorWork throws a clear error", async () => {
  routes = [
    { test: (u) => u.includes(OPENALEX_URL), status: 400, body: "{}" },
    { test: (u) => u.includes(S2_URL), status: 400, body: "{}" },
    { test: (u) => u.includes(ARXIV_URL), status: 400, body: "{}" },
  ];
  const session = createSession("pr-prior-fail");
  session.idea = "protein folding with lattice models";
  await assert.rejects(() => findPriorWork(session), /all prior work sources failed/);
});

test("hits without a DOI are skipped and counted in notes", async () => {
  routes = [
    {
      test: (u) => u.includes(OPENALEX_URL),
      status: 200,
      body: oaBody([
        { doi: null, title: "A work with no DOI at all", publication_year: 2022, cited_by_count: 0, primary_location: null, authorships: [] },
      ]),
    },
    { test: (u) => u.includes(S2_URL), status: 200, body: s2Body([]) },
    { test: (u) => u.includes(ARXIV_URL), status: 200, body: arxivFeed("") },
  ];
  const session = createSession("pr-prior-nodoi");
  session.idea = "ocean current simulation";
  const summary = await findPriorWork(session);
  assert.equal(summary.saved, 0);
  assert.ok(summary.notes.some((note) => note.includes("skipped 1 hits with no DOI")));
});

test("query falls back to session idea then title and rejects an empty query", async () => {
  routes = emptyRoutes();

  const empty = createSession("pr-prior-empty");
  await assert.rejects(() => findPriorWork(empty), /no query/);

  const withTitle = createSession("pr-prior-title");
  withTitle.title = "Distributed consensus at scale";
  const fromTitle = await findPriorWork(withTitle, { limit: 2 });
  assert.equal(fromTitle.query, "distributed consensus scale");

  const withIdea = createSession("pr-prior-idea");
  withIdea.title = "Distributed consensus at scale";
  withIdea.idea = "Byzantine fault tolerant consensus";
  const fromIdea = await findPriorWork(withIdea, { limit: 2 });
  assert.equal(fromIdea.query, "byzantine fault tolerant consensus");

  const overridden = await findPriorWork(withIdea, { query: "proof of stake finality", limit: 2 });
  assert.equal(overridden.query, "proof stake finality");
});

test("limit is clamped to the allowed range and trims the result rows", async () => {
  routes = [
    {
      test: (u) => u.includes(OPENALEX_URL),
      status: 200,
      body: oaBody([
        { doi: "https://doi.org/10.5000/w1", title: "Wireless sensor network routing one", publication_year: 2021, cited_by_count: 4, primary_location: null, authorships: [] },
        { doi: "https://doi.org/10.5000/w2", title: "Wireless sensor network routing two", publication_year: 2022, cited_by_count: 3, primary_location: null, authorships: [] },
        { doi: "https://doi.org/10.5000/w3", title: "Wireless sensor network routing three", publication_year: 2023, cited_by_count: 2, primary_location: null, authorships: [] },
        { doi: "https://doi.org/10.5000/w4", title: "Wireless sensor network routing four", publication_year: 2024, cited_by_count: 1, primary_location: null, authorships: [] },
      ]),
    },
    { test: (u) => u.includes(S2_URL), status: 200, body: s2Body([]) },
    { test: (u) => u.includes(ARXIV_URL), status: 200, body: arxivFeed("") },
  ];

  const session = createSession("pr-prior-limit");
  session.idea = "wireless sensor network routing";
  const two = await findPriorWork(session, { limit: 2 });
  assert.equal(two.limit, 2);
  assert.equal(two.rows.length, 2);

  const clamped = await findPriorWork(session, { limit: 999 });
  assert.equal(clamped.limit, 25);
});

test("fuzz: malformed source payloads never crash the tool", async () => {
  const bodies = [
    "not json",
    "null",
    "{}",
    JSON.stringify({ results: "nope" }),
    JSON.stringify({ results: [null, {}, { doi: 5, title: 7 }] }),
    JSON.stringify({ data: "nope" }),
    JSON.stringify({ data: [null, { title: null }] }),
    "<feed>garbage</feed>",
    arxivFeed("<entry><id></id></entry>"),
  ];
  let index = 0;
  for (const body of bodies) {
    index += 1;
    routes = [{ test: () => true, status: 200, body }];
    const session = createSession(`pr-prior-fuzz-${index}`);
    session.idea = `fuzzterm${index} alpha beta`;
    let summary: Awaited<ReturnType<typeof findPriorWork>> | null = null;
    let caught: unknown = null;
    try {
      summary = await findPriorWork(session);
    } catch (error) {
      caught = error;
    }
    assert.ok(summary !== null || caught instanceof Error);
    if (summary) assert.ok(Array.isArray(summary!.rows));
  }
});

test("fuzz: searchTerms, normaliseTitleKey and parseArxivFeed survive random text", () => {
  let seed = 42;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed;
  };
  for (let i = 0; i < 100; i += 1) {
    const length = next() % 200;
    let text = "";
    for (let j = 0; j < length; j += 1) text += String.fromCharCode(32 + (next() % 200));
    const terms = searchTerms(text);
    assert.ok(Array.isArray(terms));
    assert.ok(terms.length <= 12);
    assert.ok(Array.isArray(parseArxivFeed(text)));
    assert.equal(typeof normaliseTitleKey(text), "string");
  }
});

test("filler words from an idea paragraph are dropped from the query", () => {
  assert.deepEqual(searchTerms("In this paper we propose a novel framework for verifiable AI agents"), [
    "verifiable",
    "agents",
  ]);
});

test("a zero-hit search keeps the earlier prior_work rows", async () => {
  routes = emptyRoutes();
  const session = createSession("pr-prior-keep");
  session.idea = "wombat quokka";
  session.prior_work = [{ doi: "10.1000/earlier", title: "Earlier work" }];
  const summary = await findPriorWork(session, { limit: 5 });
  assert.equal(summary.saved, 0);
  assert.equal(session.prior_work.length, 1);
  assert.equal(session.prior_work[0]?.doi, "10.1000/earlier");
  assert.ok(summary.notes.some((note) => note.includes("prior_work left as it was")));
});

test("very short generic titles are not merged by title", async () => {
  routes = [
    {
      test: (u) => u.includes(OPENALEX_URL),
      status: 200,
      body: oaBody([
        { doi: "https://doi.org/10.1000/ed1", title: "Editorial", publication_year: 2021, cited_by_count: 0, primary_location: null, authorships: [] },
        { doi: "https://doi.org/10.1000/ed2", title: "Editorial", publication_year: 2022, cited_by_count: 0, primary_location: null, authorships: [] },
      ]),
    },
    { test: (u) => u.includes(S2_URL), status: 200, body: s2Body([]) },
    { test: (u) => u.includes(ARXIV_URL), status: 200, body: arxivFeed("") },
  ];
  const session = createSession("pr-prior-shorttitle");
  session.idea = "editorial notes";
  const summary = await findPriorWork(session, { limit: 5 });
  assert.equal(summary.saved, 2);
  assert.deepEqual(summary.rows.map((row) => row.doi).slice().sort(), ["10.1000/ed1", "10.1000/ed2"]);
});

test("a DOI written with a www.doi.org prefix is normalised and deduped", async () => {
  routes = [
    {
      test: (u) => u.includes(OPENALEX_URL),
      status: 200,
      body: oaBody([
        { doi: "https://www.doi.org/10.1000/WW1", title: "A work with a www prefixed DOI", publication_year: 2024, cited_by_count: 0, primary_location: null, authorships: [] },
      ]),
    },
    {
      test: (u) => u.includes(S2_URL),
      status: 200,
      body: s2Body([
        { title: "A work with a www prefixed DOI", year: 2024, venue: "", externalIds: { DOI: "10.1000/ww1" }, authors: [], abstract: null },
      ]),
    },
    { test: (u) => u.includes(ARXIV_URL), status: 200, body: arxivFeed("") },
  ];
  const session = createSession("pr-prior-wwwdoi");
  session.idea = "prefixed doi work";
  const summary = await findPriorWork(session, { limit: 5 });
  assert.equal(summary.saved, 1);
  assert.equal(summary.rows[0]?.doi, "10.1000/ww1");
});

test("arXiv feed entries with an implausible id are skipped and old ids accepted", () => {
  const xml = arxivFeed(`
    <entry><id>not-an-arxiv-id</id><title>Weird id</title><published>2024-01-01T00:00:00Z</published></entry>
    <entry><id>http://arxiv.org/abs/hep-th/9901001v2</id><title>Old style identifier paper</title><published>1999-01-01T00:00:00Z</published></entry>`);
  const hits = parseArxivFeed(xml);
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.arxivId, "hep-th/9901001");
});
