/**
 * @notice Unit tests for the evidence ledger: text cleanup, deterministic passage ranking, quote verification, the passage ladder with mocked scholarly APIs, and the reject-a-fake-quote gate.
 * @author moayaan.eth
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAPERRAID_HOME = mkdtempSync(path.join(os.tmpdir(), "paperraid-evidence-"));

const {
  extractPassages,
  fetchDocument,
  htmlToText,
  normaliseText,
  quoteIsInText,
  splitTextSentences,
  textHash,
  xmlToText,
  saveFetchedText,
  readFetchedText,
} = await import("../core/evidence.js");
const { fetchEvidenceForClaims, recordFinding } = await import("../core/ledger.js");
const { contactEmail } = await import("../util/config.js");
const { createSession } = await import("../types/session.js");
const { arxivIdOf } = await import("../sources/arxiv.js");
const { pmcIdOf } = await import("../sources/pmc.js");

type Route = { test: (url: string) => boolean; status: number; body: string | Uint8Array; type?: string };

let routes: Route[] = [];

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  for (const route of routes) {
    if (route.test(url)) {
      const body = typeof route.body === "string" ? route.body : Buffer.from(route.body);
      return new Response(body, { status: route.status, headers: { "content-type": route.type ?? "application/json" } });
    }
  }
  return new Response("no route", { status: 404 });
}) as typeof fetch;

/** Build a small multi-line PDF that pdf-parse can read. */
function miniPdf(line: string): Uint8Array {
  const words = line.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > 78) {
      lines.push(current.trim());
      current = word;
    } else {
      current = `${current} ${word}`;
    }
  }
  if (current.trim()) lines.push(current.trim());

  const objs: string[] = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
  ];
  let stream = "";
  lines.forEach((text, index) => {
    const clean = text.replace(/[\\()]/g, " ");
    stream += `BT /F1 9 Tf 36 ${760 - index * 14} Td (${clean}) Tj ET\n`;
  });
  objs.push(`<</Length ${stream.length}>>\nstream\n${stream}endstream`);
  objs.push("<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>");

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((body, index) => {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}

const PAPER_SENTENCE =
  "Autonomous agents can settle small payments on chain without a human in the loop. Proof of work wastes energy and is not used for settlement here.";
const PDF_LINE = "Autonomous agents can settle small payments on chain without a human in the loop. Programmable settlement layers let software pay for data and compute directly, which changes how small online services are priced and metered.";
const PAPER_TEXT = normaliseText(`${PAPER_SENTENCE} An unrelated paragraph talks about weather patterns in the arctic circle.`);

test("normaliseText folds ligatures, hyphen line breaks and whitespace", () => {
  assert.equal(normaliseText("e\ufb03cient  coordi-\nnation\t here"), "efficient coordination here");
  assert.equal(normaliseText("a\u00adb and\u00a0c"), "ab and c");
});

test("htmlToText drops scripts, styles and tags, keeps text", () => {
  const html = "<html><head><style>p{color:red}</style></head><body><p>Agents &amp; payments</p><script>evil()</script><p>work on <b>chain</b></p></body></html>";
  const text = htmlToText(html);
  assert.match(text, /Agents & payments/);
  assert.match(text, /work on chain/);
  assert.doesNotMatch(text, /evil|color:red|<p>/);
});

test("xmlToText keeps the article body and drops the reference list", () => {
  const xml = "<article><body><sec><p>Agents settle payments on chain.</p></sec><sec><p>Second finding here.</p></sec></body><back><ref-list><ref><mixed-citation>Some ref</mixed-citation></ref></ref-list></back></article>";
  const text = xmlToText(xml);
  assert.match(text, /Agents settle payments on chain/);
  assert.doesNotMatch(text, /Some ref/);
});

test("splitTextSentences returns sentences with offsets", () => {
  const sentences = splitTextSentences(PAPER_TEXT);
  assert.ok(sentences.length >= 3);
  assert.equal(sentences[0]!.text, "Autonomous agents can settle small payments on chain without a human in the loop.");
  assert.ok(sentences[0]!.start >= 0 && sentences[0]!.end <= PAPER_TEXT.length);
});

test("extractPassages ranks the matching sentence first and is deterministic", () => {
  const claim = "Autonomous agents can settle small payments on chain.";
  const first = extractPassages(claim, PAPER_TEXT, 3);
  const second = extractPassages(claim, PAPER_TEXT, 3);
  assert.deepEqual(first, second);
  assert.match(first[0]!.passage, /Autonomous agents can settle small payments/);
  assert.ok(first[0]!.score > 0.3);
});

test("extractPassages returns empty for an unrelated claim or empty input", () => {
  assert.deepEqual(extractPassages("Quasars emit jets from galactic nuclei", PAPER_TEXT, 3), []);
  assert.deepEqual(extractPassages("", PAPER_TEXT, 3), []);
  assert.deepEqual(extractPassages("payment", "", 3), []);
});

test("quoteIsInText ignores whitespace and ligature differences but rejects a fake quote", () => {
  assert.equal(quoteIsInText("settle small payments on chain", PAPER_TEXT), true);
  assert.equal(quoteIsInText("settle  small\npayments   on chain", PAPER_TEXT), true);
  assert.equal(quoteIsInText("agents pay each other with zero fees instantly", PAPER_TEXT), false);
});

test("text hash storage round trip", async () => {
  const hash = await saveFetchedText(PAPER_TEXT);
  assert.equal(hash, textHash(PAPER_TEXT));
  assert.equal(await readFetchedText(hash), PAPER_TEXT);
  assert.equal(await readFetchedText("deadbeef"), null);
});

test("arxivIdOf reads eprint, arXiv DOI and URL forms", () => {
  assert.equal(arxivIdOf("arXiv:1706.03762v7"), "1706.03762");
  assert.equal(arxivIdOf(undefined, "10.48550/arXiv.1304.1068", undefined), "1304.1068");
  assert.equal(arxivIdOf(undefined, undefined, "https://arxiv.org/abs/1706.03762"), "1706.03762");
  assert.equal(arxivIdOf("hep-th/9901001"), "hep-th/9901001");
  assert.equal(arxivIdOf("not an id"), undefined);
});

test("pmcIdOf reads URL and bare forms", () => {
  assert.equal(pmcIdOf("https://www.ncbi.nlm.nih.gov/pmc/articles/4221854"), "4221854");
  assert.equal(pmcIdOf("PMC4221854"), "4221854");
  assert.equal(pmcIdOf(""), undefined);
});

test("ladder: OpenAlex OA PDF wins when the download parses", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/paper.pdf" } }) },
    { test: (u) => u.endsWith("paper.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const result = await fetchDocument({
    ref: { id: "r1", doi: "10.1000/test.1", title: "Test" },
    claimSentence: "Autonomous agents can settle small payments on chain.",
    email: "moayaan.eth@gmail.com",
  });
  assert.ok("text" in result);
  if ("text" in result) {
    assert.equal(result.source_id, "openalex");
    assert.equal(result.url, "https://example.org/paper.pdf");
    assert.match(result.text, /settle small payments on chain/);
  }
});

test("ladder: Unpaywall is used when the OpenAlex PDF fails", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/broken-x.pdf" } }) },
    { test: (u) => u.includes("broken-x.pdf"), status: 404, body: "gone" },
    { test: (u) => u.includes("api.unpaywall.org/v2/"), status: 200, body: JSON.stringify({ is_oa: true, best_oa_location: { url_for_pdf: "https://example.org/copy.pdf" } }) },
    { test: (u) => u.endsWith("copy.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const result = await fetchDocument({
    ref: { id: "r2", doi: "10.1000/test.2", title: "Test" },
    claimSentence: "Agents settle small payments on chain.",
    email: "moayaan.eth@gmail.com",
  });
  assert.ok("text" in result);
  if ("text" in result) assert.equal(result.source_id, "unpaywall");
});

test("ladder: arXiv HTML is used when there is no DOI", async () => {
  routes = [
    { test: (u) => u.includes("arxiv.org/html/1706.03762"), status: 200, body: `<html><body><p>${PAPER_SENTENCE}</p><p>${"More text here. ".repeat(40)}</p></body></html>`, type: "text/html" },
  ];
  const result = await fetchDocument({
    ref: { id: "r3", eprint: "1706.03762", title: "Attention" },
    claimSentence: "Autonomous agents can settle small payments on chain.",
  });
  assert.ok("text" in result);
  if ("text" in result) {
    assert.equal(result.source_id, "arxiv");
    assert.match(result.url, /arxiv\.org\/html\/1706\.03762/);
  }
});

test("ladder: PMC XML is used through the OpenAlex pmcid", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ ids: { pmcid: "https://www.ncbi.nlm.nih.gov/pmc/articles/4221854" }, locations: [] }) },
    { test: (u) => u.includes("eutils.ncbi.nlm.nih.gov") && u.includes("id=4221854"), status: 200, body: `<article><body><p>${PAPER_SENTENCE} ${"Filler words to pass the length check. ".repeat(20)}</p></body></article>`, type: "text/xml" },
  ];
  const result = await fetchDocument({
    ref: { id: "r4", doi: "10.1038/nature12373", title: "Nature" },
    claimSentence: "Autonomous agents can settle small payments on chain.",
  });
  assert.ok("text" in result);
  if ("text" in result) assert.equal(result.source_id, "pmc");
});

test("ladder: Semantic Scholar snippet is the last rung", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 404, body: "{}" },
    { test: (u) => u.includes("api.semanticscholar.org/graph/v1/snippet/search"), status: 200, body: JSON.stringify({ data: [{ snippet: { text: "Agents settle small payments on chain using programmable settlement layers without human approval steps in between." } }] }) },
  ];
  const result = await fetchDocument({
    ref: { id: "r5", doi: "10.1000/test.5", title: "Test" },
    claimSentence: "Agents settle small payments on chain.",
  });
  assert.ok("text" in result);
  if ("text" in result) assert.equal(result.source_id, "semantic");
});

test("ladder: a paywalled reference returns a miss with a reason, not an error", async () => {
  routes = [{ test: () => true, status: 404, body: "{}" }];
  const result = await fetchDocument({
    ref: { id: "r6", doi: "10.1000/paywalled", title: "Closed" },
    claimSentence: "Agents settle payments.",
    email: "moayaan.eth@gmail.com",
  });
  assert.ok("reason" in result);
  if ("reason" in result) assert.match(result.reason, /no open access full text found/);
});

test("ladder: a rung that answered 429 is named as rate limited in the miss reason", async () => {
  routes = [{ test: (u) => u.includes("api.openalex.org"), status: 429, body: "slow down" }];
  const result = await fetchDocument({
    ref: { id: "r8", doi: "10.1000/ratelimited", title: "Slow" },
    claimSentence: "Agents settle payments.",
    email: "",
  });
  assert.ok("reason" in result);
  if ("reason" in result) assert.match(result.reason, /openalex \(rate limited\)/);
});

test("ladder: one rung throwing does not stop the rest", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org"), status: 429, body: "slow down" },
    { test: (u) => u.includes("api.unpaywall.org"), status: 429, body: "slow down" },
    { test: (u) => u.includes("arxiv.org/html/"), status: 200, body: `<html><body><p>${PAPER_SENTENCE} ${"Filler sentence for the length check. ".repeat(20)}</p></body></html>`, type: "text/html" },
  ];
  const result = await fetchDocument({
    ref: { id: "r7", doi: "10.1000/test.7", eprint: "1706.03762", title: "Test" },
    claimSentence: "Autonomous agents can settle small payments on chain.",
    email: "moayaan.eth@gmail.com",
  });
  assert.ok("text" in result);
  if ("text" in result) assert.equal(result.source_id, "arxiv");
});

function sessionWithClaim(claimSentence: string, doi: string) {
  const session = createSession("pr-test-2d", "Test paper");
  session.drafts.push({ version: 1, created: new Date().toISOString(), source: "human" });
  session.references.push({ id: "r1", raw: "Ref", title: "Test", doi, status: "found" });
  session.claims.push({ id: "c1", sentence: claimSentence, ref_id: "r1", status: "unchecked", draft_version: 1, in_tex: true });
  return session;
}

test("fetchEvidenceForClaims stores the hash, a top passage and leaves the verdict to record_finding", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/p.pdf" } }) },
    { test: (u) => u.endsWith("p.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const session = sessionWithClaim("Autonomous agents can settle small payments on chain", "10.1000/test.18");
  const result = await fetchEvidenceForClaims(session, [], "moayaan.eth@gmail.com");
  assert.equal(result.checked, 1);
  assert.equal(result.fetched, 1);
  assert.equal(session.evidence.length, 1);
  assert.equal(session.evidence[0]!.verdict, "not_verified");
  assert.equal(session.evidence[0]!.source_id, "openalex");
  assert.match(session.evidence[0]!.passage, /Autonomous agents/);
  assert.equal(session.evidence[0]!.text_hash.length, 64);
  assert.equal(session.claims[0]!.status, "unchecked");
});

test("fetchEvidenceForClaims marks a paywalled claim not_verified with a reason note", async () => {
  routes = [{ test: () => true, status: 404, body: "{}" }];
  const session = sessionWithClaim("Agents settle payments.", "10.1000/closed");
  const result = await fetchEvidenceForClaims(session, [], "moayaan.eth@gmail.com");
  assert.equal(result.fetched, 0);
  assert.equal(session.evidence.length, 1);
  assert.equal(session.evidence[0]!.verdict, "not_verified");
  assert.equal(session.evidence[0]!.source_id, "none");
  assert.match(session.evidence[0]!.note ?? "", /no open access full text found/);
});

test("record_finding rejects a planted fake quote", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/p.pdf" } }) },
    { test: (u) => u.endsWith("p.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const session = sessionWithClaim("Autonomous agents can settle small payments on chain", "10.1000/test.20");
  await fetchEvidenceForClaims(session, [], "moayaan.eth@gmail.com");
  await assert.rejects(
    () =>
      recordFinding(session, {
        claim_id: "c1",
        verdict: "supported",
        quote: "The protocol removes all settlement fees permanently for every user.",
      }),
    /quote rejected/,
  );
  assert.equal(session.claims[0]!.status, "unchecked");
});

test("record_finding accepts a real quote and updates the claim and evidence row", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/p.pdf" } }) },
    { test: (u) => u.endsWith("p.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const session = sessionWithClaim("Autonomous agents can settle small payments on chain", "10.1000/test.21");
  await fetchEvidenceForClaims(session, [], "moayaan.eth@gmail.com");
  const result = await recordFinding(session, {
    claim_id: "c1",
    verdict: "supported",
    quote: "Autonomous agents can settle small payments on chain without a human in the loop.",
    issue: "none",
  });
  assert.equal(result.evidence?.verdict, "supported");
  assert.equal(session.claims[0]!.status, "supported");
  assert.equal(session.findings.length, 1);
});

test("record_finding needs a fetched text before any supported verdict", async () => {
  const session = sessionWithClaim("Agents settle payments.", "10.1000/test.1");
  await assert.rejects(
    () => recordFinding(session, { claim_id: "c1", verdict: "supported", quote: "Agents settle payments." }),
    /run fetch_evidence first/,
  );
});

test("record_finding accepts a sentence that is not in the tex yet", async () => {
  const session = createSession("pr-test-2d-new", "Drafting");
  const result = await recordFinding(session, {
    sentence: "Cross chain settlement removes the need for a trusted relayer.",
    ref_id: "z1",
    verdict: "not_verified",
  });
  assert.equal(result.created_claim, true);
  assert.equal(session.claims[0]!.in_tex, false);
  assert.equal(session.claims[0]!.status, "not_verified");
});

test("contactEmail prefers the explicit value then the environment", () => {
  const saved = process.env.PAPERRAID_EMAIL;
  delete process.env.PAPERRAID_EMAIL;
  assert.equal(contactEmail("a@b.c"), "a@b.c");
  process.env.PAPERRAID_EMAIL = "env@example.org";
  assert.equal(contactEmail(), "env@example.org");
  assert.equal(contactEmail("explicit@example.org"), "explicit@example.org");
  if (saved) process.env.PAPERRAID_EMAIL = saved;
  else delete process.env.PAPERRAID_EMAIL;
});

test("fuzz: random strings never throw in the text helpers", () => {
  const alphabet = "abc <>/&;\n\t\u00a0\ufb01 -12";
  for (let i = 0; i < 200; i += 1) {
    let s = "";
    const length = Math.floor(Math.random() * 300);
    for (let j = 0; j < length; j += 1) s += alphabet[Math.floor(Math.random() * alphabet.length)]!;
    assert.doesNotThrow(() => normaliseText(s));
    assert.doesNotThrow(() => htmlToText(s));
    assert.doesNotThrow(() => xmlToText(s));
    assert.doesNotThrow(() => extractPassages(s.slice(0, 60), s, 3));
    assert.doesNotThrow(() => quoteIsInText(s.slice(0, 40), s));
    assert.equal(typeof quoteIsInText(s, s), "boolean");
  }
});

test("fuzz: a 400 sentence document ranks in under two seconds", () => {
  const doc = Array.from({ length: 400 }, (_, i) => `Sentence number ${i} covers settlement layer design for autonomous agents and payments.`).join(" ");
  const start = Date.now();
  const candidates = extractPassages("settlement layer design for autonomous agents", doc, 3);
  assert.ok(candidates.length > 0);
  assert.ok(Date.now() - start < 2000);
});

// Adversarial pass: the cases that broke a first version of the ledger

let fetchCalls = 0;
const innerFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  fetchCalls += 1;
  return innerFetch(input as never, init as never);
}) as typeof fetch;

test("quoteIsInText folds typographic quotes and dashes on both sides", () => {
  const doc = "The protocol uses the \u201cPayment Required\u201d status code \u2014 a standard cycle.";
  assert.equal(quoteIsInText('the "Payment Required" status code - a standard', doc), true);
  assert.equal(quoteIsInText("the \u2018Payment Required\u2019 status code", doc), false);
  assert.equal(quoteIsInText("uses the “Payment Required” status code", doc), true);
});

test("pmcIdOf ignores digits inside an unrelated URL", () => {
  assert.equal(pmcIdOf("https://example.com/2021/paper"), undefined);
  assert.equal(pmcIdOf("https://arxiv.org/abs/1706.03762"), undefined);
  assert.equal(pmcIdOf("https://pmc.ncbi.nlm.nih.gov/articles/PMC4221854/"), "4221854");
  assert.equal(pmcIdOf("4221854"), "4221854");
});

test("a DOI written as a full URL still resolves on the ladder", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:10.1000/url.1"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/u.pdf" } }) },
    { test: (u) => u.endsWith("u.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const result = await fetchDocument({
    ref: { id: "r-url", doi: "https://doi.org/10.1000/url.1", title: "t" },
    claimSentence: "Autonomous agents can settle small payments on chain.",
    email: "moayaan.eth@gmail.com",
  });
  assert.ok("text" in result);
  if ("text" in result) assert.equal(result.source_id, "openalex");
});

test("a PDF served as text/plain is still parsed through the %PDF magic check", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/plain.pdf" } }) },
    { test: (u) => u.endsWith("plain.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "text/plain" },
  ];
  const result = await fetchDocument({
    ref: { id: "r-plain", doi: "10.1000/plain.1", title: "t" },
    claimSentence: "Autonomous agents can settle small payments on chain.",
  });
  assert.ok("text" in result);
});

test("an HTML landing page behind a pdf link is skipped instead of parsed as a PDF", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/page.pdf" } }) },
    { test: (u) => u.endsWith("page.pdf"), status: 200, body: "<html><body>Sign in to read</body></html>", type: "text/html" },
  ];
  const result = await fetchDocument({
    ref: { id: "r-html", doi: "10.1000/html.1", title: "t" },
    claimSentence: "Autonomous agents can settle small payments on chain.",
  });
  assert.ok("reason" in result);
});

test("two claims on one reference download the document only once", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/memo.pdf" } }) },
    { test: (u) => u.endsWith("memo.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const session = createSession("pr-memo", "Memo");
  session.drafts.push({ version: 1, created: new Date().toISOString(), source: "human" });
  session.references.push({ id: "r1", raw: "r", title: "t", doi: "10.1000/memo.1", status: "found" });
  session.claims.push({ id: "c1", sentence: "Autonomous agents can settle small payments on chain", ref_id: "r1", status: "unchecked", draft_version: 1, in_tex: true });
  session.claims.push({ id: "c2", sentence: "Programmable settlement layers let software pay for data", ref_id: "r1", status: "unchecked", draft_version: 1, in_tex: true });

  const before = fetchCalls;
  const result = await fetchEvidenceForClaims(session, [], "moayaan.eth@gmail.com");
  assert.equal(result.checked, 2);
  assert.equal(result.fetched, 2);
  const pdfCalls = fetchCalls - before;
  assert.ok(pdfCalls <= 3, `expected at most 3 network calls, saw ${pdfCalls}`);
  assert.equal(session.evidence.length, 2);
  assert.equal(session.evidence[0]!.text_hash, session.evidence[1]!.text_hash);
});

test("invariant: a quote can never be stored without a fetched text", async () => {
  for (const verdict of ["supported", "unsupported", "not_verified"] as const) {
    const session = createSession(`pr-inv-${verdict}`, "Inv");
    session.claims.push({ id: "c1", sentence: "agents pay", ref_id: "r1", status: "unchecked", draft_version: 1, in_tex: true });
    await assert.rejects(
      () => recordFinding(session, { claim_id: "c1", verdict, quote: "a quote with no fetched text behind it" }),
      /no fetched text/,
    );
    assert.equal(session.evidence.length, 0);
  }
});

test("invariant: every supported row points at a stored text that really contains its quote", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/inv.pdf" } }) },
    { test: (u) => u.endsWith("inv.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const session = createSession("pr-inv2", "Inv2");
  session.drafts.push({ version: 1, created: new Date().toISOString(), source: "human" });
  session.references.push({ id: "r1", raw: "r", title: "t", doi: "10.1000/inv.2", status: "found" });
  session.claims.push({ id: "c1", sentence: "Autonomous agents can settle small payments on chain", ref_id: "r1", status: "unchecked", draft_version: 1, in_tex: true });
  await fetchEvidenceForClaims(session, [], "moayaan.eth@gmail.com");
  const row = session.evidence[0]!;
  await recordFinding(session, { claim_id: "c1", verdict: "supported", quote: row.passage });
  const text = await readFetchedText(session.evidence[0]!.text_hash);
  assert.ok(text);
  assert.equal(quoteIsInText(session.evidence[0]!.passage, text ?? ""), true);
});

test("fuzz: random quotes are never accepted against a real fetched text", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/fz.pdf" } }) },
    { test: (u) => u.endsWith("fz.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const session = createSession("pr-fuzz", "Fuzz");
  session.drafts.push({ version: 1, created: new Date().toISOString(), source: "human" });
  session.references.push({ id: "r1", raw: "r", title: "t", doi: "10.1000/fuzz.1", status: "found" });
  session.claims.push({ id: "c1", sentence: "Autonomous agents can settle small payments on chain", ref_id: "r1", status: "unchecked", draft_version: 1, in_tex: true });
  await fetchEvidenceForClaims(session, [], "moayaan.eth@gmail.com");
  const alphabet = "abcdefghij klmnop.,-%PDF()<>\"'\n";
  for (let i = 0; i < 60; i += 1) {
    let quote = "zz";
    for (let j = 0; j < 40; j += 1) quote += alphabet[Math.floor(Math.random() * alphabet.length)]!;
    await assert.rejects(() => recordFinding(session, { claim_id: "c1", verdict: "supported", quote }), /quote rejected/);
  }
  assert.equal(session.claims[0]!.status, "unchecked");
});

test("an oversized quote is rejected quickly without scanning whole documents", async () => {
  routes = [
    { test: (u) => u.includes("api.openalex.org/works/doi:"), status: 200, body: JSON.stringify({ best_oa_location: { pdf_url: "https://example.org/big.pdf" } }) },
    { test: (u) => u.endsWith("big.pdf"), status: 200, body: miniPdf(PDF_LINE), type: "application/pdf" },
  ];
  const session = createSession("pr-bigquote", "Big");
  session.drafts.push({ version: 1, created: new Date().toISOString(), source: "human" });
  session.references.push({ id: "r1", raw: "r", title: "t", doi: "10.1000/big.1", status: "found" });
  session.claims.push({ id: "c1", sentence: "Autonomous agents can settle small payments on chain", ref_id: "r1", status: "unchecked", draft_version: 1, in_tex: true });
  await fetchEvidenceForClaims(session, [], "moayaan.eth@gmail.com");
  const huge = "not in the document ".repeat(5000);
  const start = Date.now();
  await assert.rejects(() => recordFinding(session, { claim_id: "c1", verdict: "supported", quote: huge }), /quote rejected/);
  assert.ok(Date.now() - start < 2000);
});
