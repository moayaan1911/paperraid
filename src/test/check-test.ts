/**
 * @notice Unit tests for check_references: mocked Crossref and DataCite responses cover found, DataCite fallback, not found, title search, mismatch, retraction, skip and id filter paths.
 * @author moayaan.eth
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-check-"));

const { checkReferences, checkOneReference, normaliseDoi, titleSimilarity, isTitleMatch } = await import("../core/check.js");
const { createSession } = await import("../types/session.js");

type Route = { test: (url: string) => boolean; status: number; body: unknown };

let routes: Route[] = [];
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  for (const route of routes) {
    if (route.test(url)) {
      return new Response(JSON.stringify(route.body), {
        status: route.status,
        headers: { "content-type": "application/json" },
      });
    }
  }
  return new Response(JSON.stringify({ message: "no route" }), { status: 404 });
}) as typeof fetch;

function crossrefWork(doi: string, title: string, year: number, authors: string[]) {
  return {
    message: {
      DOI: doi,
      title: [title],
      author: authors.map((a) => {
        const [family, given] = a.split(", ");
        return { family, given };
      }),
      "published-print": { "date-parts": [[year]] },
      type: "journal-article",
    },
  };
}

function dataciteWork(doi: string, title: string, year: number, authors: string[]) {
  return {
    data: {
      id: doi,
      attributes: {
        doi,
        titles: [{ title }],
        creators: authors.map((name) => ({ name })),
        publicationYear: year,
        types: { resourceTypeGeneral: "Preprint" },
      },
    },
  };
}

test("normaliseDoi strips resolver prefixes and lowercases", () => {
  assert.equal(normaliseDoi("https://doi.org/10.1038/NATURE12373"), "10.1038/nature12373");
  assert.equal(normaliseDoi("doi: 10.1000/XYZ"), "10.1000/xyz");
  assert.equal(normaliseDoi("  "), undefined);
});

test("titleSimilarity handles punctuation, stopwords and case", () => {
  const score = titleSimilarity(
    "A Cross-Chain Architecture for Coupling ERC-8004 with x402!",
    "cross chain architecture for coupling ERC 8004 with x402",
  );
  assert.equal(score, 1);
  assert.ok(titleSimilarity("Totally different title", "Another paper entirely") < 0.2);
});

test("DOI found on Crossref with matching title, year and author is found", async () => {
  routes = [
    {
      test: (u) => u.includes("api.crossref.org/works/10.1000/good"),
      status: 200,
      body: crossrefWork("10.1000/good", "Agent Payments on Chain", 2024, ["Smith, Jane", "Doe, John"]),
    },
    { test: (u) => u.includes("filter=updates"), status: 200, body: { message: { items: [] } } },
  ];
  const ref = { id: "good", raw: "Good entry", title: "Agent Payments on Chain", authors: ["Smith, Jane"], year: 2024, doi: "10.1000/good", status: "unchecked" as const };
  const row = await checkOneReference(ref);
  assert.equal(row.status, "found");
  assert.equal(row.agency, "crossref");
  assert.equal(row.resolved_doi, "10.1000/good");
  assert.equal(row.title_similarity, 1);
  assert.equal(row.year_match, true);
  assert.equal(row.authors_match, true);
});

test("Crossref 404 falls through to DataCite (Zenodo DOI)", async () => {
  routes = [
    { test: (u) => u.includes("api.crossref.org/works/10.5281"), status: 404, body: { status: "not-found" } },
    {
      test: (u) => u.includes("api.datacite.org/dois/10.5281/zenodo.21394562"),
      status: 200,
      body: dataciteWork("10.5281/zenodo.21394562", "Cross Chain Agent Identity", 2026, ["Siddiqui, MD Ayaan"]),
    },
  ];
  const ref = { id: "z1", raw: "Zenodo entry", title: "Cross Chain Agent Identity", authors: ["Siddiqui, MD Ayaan"], year: 2026, doi: "10.5281/zenodo.21394562", status: "unchecked" as const };
  const row = await checkOneReference(ref);
  assert.equal(row.status, "found");
  assert.equal(row.agency, "datacite");
  assert.match(row.note, /retraction data is checked on Crossref only/);
});

test("DOI missing on both agencies is not_found", async () => {
  routes = [
    { test: (u) => u.includes("crossref.org/works/10.9999/fake"), status: 404, body: {} },
    { test: (u) => u.includes("datacite.org/dois/10.9999/fake"), status: 404, body: {} },
  ];
  const row = await checkOneReference({ id: "fake", raw: "x", title: "Fake", doi: "10.9999/fake", status: "unchecked" });
  assert.equal(row.status, "not_found");
  assert.match(row.note, /not registered in Crossref or DataCite/);
});

test("no DOI, title search match on Crossref is found with a note", async () => {
  routes = [
    {
      test: (u) => u.includes("crossref.org/works?") && u.includes("query.bibliographic"),
      status: 200,
      body: { message: { items: [crossrefWork("10.1000/foundbytitle", "Deep Learning for Graphs", 2021, ["Lee, Ann"]).message] } },
    },
    { test: (u) => u.includes("filter=updates"), status: 200, body: { message: { items: [] } } },
  ];
  const row = await checkOneReference({ id: "s1", raw: "x", title: "Deep learning for graphs", year: 2021, status: "unchecked" });
  assert.equal(row.status, "found");
  assert.equal(row.resolved_doi, "10.1000/foundbytitle");
  assert.match(row.note, /matched by title search/);
});

test("no DOI and nothing matches is not_found with a not-indexed note", async () => {
  routes = [
    { test: (u) => u.includes("crossref.org/works?"), status: 200, body: { message: { items: [crossrefWork("10.1000/other", "Unrelated Widgets", 2019, ["Zed, Zoe"]).message] } } },
    { test: (u) => u.includes("datacite.org/dois?"), status: 200, body: { data: [{ attributes: { doi: "10.5281/other", titles: [{ title: "Unrelated" }] } }] } },
  ];
  const row = await checkOneReference({ id: "blog", raw: "x", title: "A Blog Post on x402 Payments", status: "unchecked" });
  assert.equal(row.status, "not_found");
  assert.match(row.note, /not the same as fabricated/);
});

test("title mismatch and year mismatch are both reported", async () => {
  routes = [
    {
      test: (u) => u.includes("works/10.1000/wrong"),
      status: 200,
      body: crossrefWork("10.1000/wrong", "A Completely Different Study", 2018, ["Smith, Jane"]),
    },
    { test: (u) => u.includes("filter=updates"), status: 200, body: { message: { items: [] } } },
  ];
  const row = await checkOneReference({
    id: "w",
    raw: "x",
    title: "Agent Payments on Chain",
    authors: ["Smith, Jane"],
    year: 2024,
    doi: "10.1000/wrong",
    status: "unchecked",
  });
  assert.equal(row.status, "mismatch");
  assert.match(row.note, /title differs/);
  assert.match(row.note, /year differs/);
});

test("author mismatch alone gives mismatch", async () => {
  routes = [
    {
      test: (u) => u.includes("works/10.1000/author"),
      status: 200,
      body: crossrefWork("10.1000/author", "Agent Payments on Chain", 2024, ["Nguyen, Van"]),
    },
    { test: (u) => u.includes("filter=updates"), status: 200, body: { message: { items: [] } } },
  ];
  const row = await checkOneReference({
    id: "a",
    raw: "x",
    title: "Agent Payments on Chain",
    authors: ["Smith, Jane"],
    year: 2024,
    doi: "10.1000/author",
    status: "unchecked",
  });
  assert.equal(row.status, "mismatch");
  assert.equal(row.authors_match, false);
  assert.match(row.note, /authors differ/);
});

test("retraction notice turns the row into retracted", async () => {
  routes = [
    {
      test: (u) => u.includes("works/10.1000/retracted"),
      status: 200,
      body: crossrefWork("10.1000/retracted", "Agent Payments on Chain", 2024, ["Smith, Jane"]),
    },
    {
      test: (u) => u.includes("filter=updates"),
      status: 200,
      body: {
        message: {
          items: [
            {
              DOI: "10.1000/retraction-notice",
              type: "journal-article",
              "update-to": [{ DOI: "10.1000/retracted", type: "retraction" }],
            },
          ],
        },
      },
    },
  ];
  const row = await checkOneReference({
    id: "r",
    raw: "x",
    title: "Agent Payments on Chain",
    authors: ["Smith, Jane"],
    year: 2024,
    doi: "10.1000/retracted",
    status: "unchecked",
  });
  assert.equal(row.status, "retracted");
  assert.equal(row.retraction_notice, "10.1000/retraction-notice");
});

test("session summary counts rows, skips checked refs and filters by ids", async () => {
  routes = [
    {
      test: (u) => u.includes("works/10.1000/s1"),
      status: 200,
      body: crossrefWork("10.1000/s1", "First Paper", 2024, ["Smith, Jane"]),
    },
    { test: (u) => u.includes("filter=updates"), status: 200, body: { message: { items: [] } } },
    { test: (u) => u.includes("works/10.1000/s2"), status: 404, body: {} },
    { test: (u) => u.includes("datacite.org/dois/10.1000/s2"), status: 404, body: {} },
    { test: (u) => u.includes("works/10.1000/s3"), status: 404, body: {} },
    { test: (u) => u.includes("datacite.org/dois/10.1000/s3"), status: 404, body: {} },
  ];
  const session = createSession("sess-1", "Fixture");
  session.references = [
    { id: "s1", raw: "x", title: "First Paper", authors: ["Smith, Jane"], year: 2024, doi: "10.1000/s1", status: "unchecked" },
    { id: "s2", raw: "y", title: "Second Paper", doi: "10.1000/s2", status: "unchecked" },
    { id: "s3", raw: "z", title: "Third Paper", doi: "10.1000/s3", status: "unchecked" },
  ];
  const summary = await checkReferences(session);
  assert.equal(summary.checked, 3);
  assert.equal(summary.found, 1);
  assert.equal(summary.not_found, 2);
  assert.equal(session.references[0]!.status, "found");
  assert.equal(session.references[1]!.status, "not_found");

  const again = await checkReferences(session);
  assert.equal(again.checked, 0);
  assert.equal(again.skipped, 3);

  const rechecked = await checkReferences(session, { ids: ["s2"], recheck: true });
  assert.equal(rechecked.checked, 1);
  assert.equal(rechecked.rows[0]!.id, "s2");
});

test("DOI trailing punctuation is stripped before lookup", () => {
  assert.equal(normaliseDoi("10.1000/xyz."), "10.1000/xyz");
  assert.equal(normaliseDoi("doi:10.1000/xyz, "), "10.1000/xyz");
  assert.equal(normaliseDoi("https://doi.org/10.1000/xyz);"), "10.1000/xyz");
});

test("multi-word surnames match with or without same prefix", () => {
  // entry has no comma, index has comma style
  routes = [
    { test: (u) => u.includes("works/10.1000/vdb") || u.includes("works/10.1000/vdb"), status: 200, body: crossrefWork("10.1000/vdb", "Agent Payments Study", 2024, ["van der Berg, Jan"]) },
    { test: (u) => u.includes("filter=updates"), status: 200, body: { message: { items: [] } } },
  ];
  return (async () => {
    const row = await checkOneReference({ id: "v", raw: "x", title: "Agent Payments Study", authors: ["Jan van der Berg"], year: 2024, doi: "10.1000/vdb", status: "unchecked" });
    assert.equal(row.authors_match, true);
    assert.equal(row.status, "found");
    const row2 = await checkOneReference({ id: "v2", raw: "x", title: "Agent Payments Study", authors: ["Berg, J."], year: 2024, doi: "10.1000/vdb", status: "unchecked" });
    assert.equal(row2.authors_match, true);
  })();
});

test("short titles need an exact normalised match", () => {
  assert.equal(isTitleMatch("x402 payments", "x402 payments"), true);
  assert.equal(isTitleMatch("x402", "x402 protocol"), false);
});

test("an index record with no title does not produce a title mismatch", async () => {
  routes = [
    { test: (u) => u.includes("works/10.1000/notitle") || u.includes("works/10.1000/notitle"), status: 200, body: { message: { DOI: "10.1000/notitle", title: [], type: "journal-article" } } },
    { test: (u) => u.includes("filter=updates"), status: 200, body: { message: { items: [] } } },
  ];
  const row = await checkOneReference({ id: "nt", raw: "x", title: "Some Paper Title Here", doi: "10.1000/notitle", status: "unchecked" });
  assert.equal(row.status, "found");
  assert.match(row.note, /no title to compare/);
});

test("one failing lookup does not abort the rest of the session", async () => {
  const working = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("10.1000/boom") || url.includes("10.1000/boom")) throw new Error("network down");
    return working(input as string, init);
  }) as typeof fetch;
  routes = [
    { test: (u) => u.includes("works/10.1000/ok") || u.includes("works/10.1000/ok"), status: 200, body: crossrefWork("10.1000/ok", "Fine Paper Title", 2024, ["Doe, Jane"]) },
    { test: (u) => u.includes("filter=updates"), status: 200, body: { message: { items: [] } } },
  ];
  const session = createSession("sess-err", "Err");
  session.references = [
    { id: "boom", raw: "a", title: "Breaking Paper Here", doi: "10.1000/boom", status: "unchecked" },
    { id: "ok", raw: "b", title: "Fine Paper Title", authors: ["Doe, Jane"], year: 2024, doi: "10.1000/ok", status: "unchecked" },
  ];
  const summary = await checkReferences(session);
  assert.equal(summary.rows.length, 2);
  assert.equal(summary.rows[0]!.status, "unchecked");
  assert.match(summary.rows[0]!.note, /lookup failed, retry later/);
  assert.equal(summary.rows[1]!.status, "found");
  globalThis.fetch = working;
});

test("a search match stores the resolved DOI on the reference", async () => {
  routes = [
    { test: (u) => u.includes("query.bibliographic"), status: 200, body: { message: { items: [crossrefWork("10.1000/bysearch", "Graph Learning Systems", 2021, ["Lee, Ann"]).message] } } },
    { test: (u) => u.includes("filter=updates"), status: 200, body: { message: { items: [] } } },
  ];
  const session = createSession("sess-s", "S");
  session.references = [{ id: "g", raw: "x", title: "Graph Learning Systems", year: 2021, status: "unchecked" }];
  await checkReferences(session);
  assert.equal(session.references[0]!.resolved_doi, "10.1000/bysearch");
});

test("fuzz: odd DOIs and titles never throw and always yield one row per reference", async () => {
  let seed = 42;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const alphabet = "10.abcXYZ/#?:% ()<>-.,";
  routes = [];
  const session = createSession("sess-fuzz", "Fuzz");
  for (let i = 0; i < 25; i += 1) {
    let doi = "10.";
    const len = 2 + Math.floor(rnd() * 18);
    for (let j = 0; j < len; j += 1) doi += alphabet[Math.floor(rnd() * alphabet.length)]!;
    const ref: { id: string; raw: string; doi: string; title?: string; status: "unchecked" } = {
      id: `r${i}`,
      raw: "x",
      doi,
      status: "unchecked",
    };
    if (rnd() > 0.5) ref.title = "Some Random Paper Title";
    session.references.push(ref as never);
  }
  const summary = await checkReferences(session);
  assert.equal(summary.rows.length, 25);
  for (const row of summary.rows) {
    assert.ok(["found", "not_found", "mismatch", "retracted", "unchecked"].includes(row.status));
    assert.equal(typeof row.note, "string");
  }
});

test("cleanup", () => {
  globalThis.fetch = realFetch;
});
