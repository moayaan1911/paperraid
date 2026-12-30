# DEV.md: how PaperRaid was built

This is the working log for PaperRaid: the build order, the decisions, the research that backed each step, the quality gates and the honest list of what broke on the way. Every number in this file comes from a real run in this repo.

- Product: PaperRaid, Copilot for Research Publications (MCP server, npm `paperraid`, bin `paperraid-mcp`)
- Owner: MD Ayaan Siddiqui ([moayaan.com](https://moayaan.com))
- Built with: Hermes Agent (Nous Research) running DeepSeek V4 Flash, driven from the brief in `AGENTS.md`
- Stack: TypeScript ESM, Node.js 22 or newer, MCP SDK v2 (`@modelcontextprotocol/server` 2.6.0), `zod` 4, `pdf-parse` 2.4.5, `node --test`
- Landing page: Next.js 16 in `web/` (see [web/README.md](web/README.md))
- Research rules: firecrawl before every step and before every verify pass, official docs only, zero invented API facts
- Repo status: Steps 1 to 4 complete and verified, Step 5 (ship) pending

---

## 1. Starting point

The previous build (`paperraid@0.1.7`, August 2026) was a small MCP server: extract a PDF, hand over five reviewer personas, store findings, write a markdown report. It worked, but it added nothing a pasted prompt could not do, and real research work is the whole loop: finding what already exists, checking that citations actually support the sentence, fixing the argument, comparing versions, picking a venue.

The owner had written and published two papers alone, with no supervisor and no budget, while hunting for a PhD. The pain was the whole loop, not one step. So the repo was rebuilt from zero as a research co-pilot with one rule per feature: it must be live data or persistent state that a chat window cannot produce.

What never moved:

- zero API keys (free keys allowed), zero server-side LLM calls (the host agent is the brain)
- MCP only, no CLI
- $0 budget: no paid API, no paid data, no paid hosting
- never invent a reference, a quote or a DOI

The 0.1.7 build stays on npm as history. This repo is PaperRaid, rebuilt.

## 2. How the work was divided

`AGENTS.md` is the run book. The build order lived there from day one, so every session knew the next step, the exit test and the rules.

| Step | What got built | Exit |
|---|---|---|
| 1 | Fresh project: TypeScript ESM, MCP SDK v2, session schema (zod), server boots | build clean, server lists 0 tools |
| 2 | Core pipeline: 2A survey of existing tools, 2B `load_paper`, 2C `check_references`, 2D `fetch_evidence` + `record_finding` | evidence ledger rows on a real paper |
| 3 | Co-writer layer: 3A `find_prior_work`, 3B five writing prompts + the gate | idea to drafted section with ledger rows |
| 4 | Finish product and web: 4A drafts + `compare_drafts` + number consistency, 4B landing page, 4C `shortlist_venues` + idea check + `generate_report` + review persona prompts, 4D planted-error benchmark, 4E README + diagrams, 4F feedback fixes | full run + tests + benchmark + site builds |
| 5 | Ship: npm 1.0.0 publish, landing page deploy, fresh install verify | npm and site live, verified |

The owner ran every git command, publish and deploy. The agent wrote code, tests and docs, and stopped to ask whenever a step needed a permission, a file or a second opinion.

## 3. Research log (firecrawl before every step)

Nothing was written from memory. Each step started by pulling the official docs, and where the docs disagreed with a blog, the docs won.

| Topic | What the docs said, and where it landed |
|---|---|
| MCP server API | MCP SDK v2 (`@modelcontextprotocol/server`), `registerTool` / `registerPrompt`, stdio transport; error codes: bad params `-32602` |
| OpenAlex | search + filter syntax (`filter=...`, `.search` keys), sources API with `apc_usd`, `is_oa`, `is_in_doaj`; keyless daily budget shared per network, a free key lifts it 10x; rate limited responses carry `Retry-After`; resets 05:30 IST (`check_references`, `find_prior_work`, `shortlist_venues`, `fetch_evidence`) |
| Crossref | DOI metadata, polite pool email, retraction notices are found from the notice side (`filter=updates:<doi>`), not from the retracted record itself (`check_references`) |
| DataCite | DOI metadata for Zenodo and DataCite registered DOIs; used when Crossref answers 404 (`check_references`, `find_prior_work`) |
| DOAJ | API v3 journal search (`/api/v3/search/journals/<query>`), record carries `bibjson.apc` and the waiver flag (`shortlist_venues`) |
| Unpaywall | `api.unpaywall.org/v2/<doi>?email=<you>`; needs a contact email (`PAPERRAID_EMAIL`) (`fetch_evidence`) |
| arXiv, PMC, Semantic Scholar | arXiv terms: one request every 3 seconds; PMC open access XML; Semantic Scholar snippet search pinned to the cited paper (`fetch_evidence`) |
| Number consistency | printed precision rounding (92.4 matches 92.41), abstract numbers vs body and tables, findings are warnings (`src/core/consistency.ts`, `src/core/drafts.ts`) |
| Benchmark practice | mutation testing (mutation score = killed mutants over total) and true/false positive scoring with clean controls; this drove the 4D benchmark and its mutation probe |
| MCP client install | Claude Code `claude mcp add`, Codex `codex mcp add` and `[mcp_servers.x]` in `config.toml`, OpenCode v2 `mcp.servers` local command array, Cursor `mcpServers` in `mcp.json` (README install section) |

## 4. Step by step

### Step 1: fresh project

Wiped the 0.1.7 code. New `package.json` (ESM, Node >= 22, bin `paperraid-mcp`), `tsconfig.json`, the session model in `src/types/session.ts` (zod schemas for sessions, claims, references, evidence rows, drafts, prior work, venues, findings), and a server factory that boots with nothing registered. Exit: build clean, 0 tools.

### Step 2: core pipeline

2A tested the existing free tools first (citation checkers on npm and PyPI) to see what they actually do and what gap PaperRaid fills: no local state, no quote gate, no draft history, no venue fees. The gap list is in `.research/paperraid-2a-gap-list.md`.

2B `load_paper` (`src/core/latex.ts`, `src/core/bib.ts`, `src/core/load.ts`): parse `.tex` + `.bib` (or `thebibliography`), split sentences, map claims to citation keys, save a draft snapshot, report cited-but-not-listed and listed-but-not-cited. 18 tests plus a fuzz file on first pass, and the verify pass found and fixed 9 bugs.

2C `check_references` (`src/core/check.ts`, `src/sources/crossref.ts`, `src/sources/datacite.ts`): Crossref first, DataCite on 404, title search when there is no DOI, compare title, year and authors, flag retractions, write the status back into the session.

2D `fetch_evidence` + `record_finding` (`src/core/evidence.ts`, `src/core/ledger.ts`): the open access ladder (OpenAlex OA PDF, Unpaywall, arXiv HTML/PDF, PMC XML, Semantic Scholar snippet), text saved with a sha256 hash, and the quote gate: a verdict is rejected unless its quote is present in the fetched text. SORMI pass 1 ran after Step 2: 30 findings, fixed and verified.

### Step 3: co-writer layer

3A `find_prior_work` (`src/core/prior.ts`, `src/sources/openalex.ts`, `semantic.ts`, `arxiv.ts`): query OpenAlex, Semantic Scholar and arXiv, merge and dedupe by DOI, rank by shared terms with the idea paragraph, skip placeholder rows, and return an idea check naming the terms no returned work mentions (lexical match only, stated as such, never a "novelty score").

3B writing prompts (`src/prompts/`): `outline_paper`, `draft_section`, `draft_related_work`, `revise_section`, `respond_to_reviewers`, each wired to the session and the evidence ledger, and the drafting prompts carry the gate: every cited sentence needs a ledger row. SORMI pass 2: 7 findings, fixed.

### Step 4: finish the product and the web

4A `compare_drafts` + abstract number consistency: `src/core/drafts.ts` (`captureDraftSnapshot`, `carryVerdictsForward`, `compareDrafts` with buckets fixed / newly_broken / still_open / new_unchecked, caps and reference delta) and `src/core/consistency.ts` (`checkAbstractNumbers`, rounding tolerant). Verify pass: 18 probes, one real defect found and fixed (a newline in a section name could inject a line into a review prompt, patched with a `cell()` cleaner on section names).

4B landing page in `web/` (Next.js 16 App Router, React 19, Tailwind 4): content lives in `web/lib/content.ts` (8 tools, 5 prompts, the 10-step loop, install tabs, evidence ledger example), metadata routes (robots, sitemap, manifest), OG image, icons, `llms.txt`, JSON-LD. SORMI pass 3 on the web app: 12 findings, fixed and verified (keyboard navigation, overflow at 390/768/1440, a11y labels, metadata).

4C venues, idea check, report and review personas: `src/sources/doaj.ts`, `src/core/venues.ts`, `shortlist_venues` (zero fee route first, fee from OpenAlex `apc_usd` plus DOAJ charge record, deadlines never guessed), `src/core/ideas.ts` (lexical idea check), `generate_report` (markdown + JSON + AI use disclosure note), five review persona prompts (`review_methodologist`, `review_domain_expert`, `review_skeptic`, `review_reproducibility`, `review_meta_reviewer`). Verify pass 18 probes, one candidate defect fixed (see challenges). SORMI pass 4 on the whole project: 7 findings; the error handling four (429 hints per host, host only HTTP error text, prompt errors as `-32602`, rate limited ladder rungs) and the untrusted-data notice were fixed, 180 of 180 tests.

4D planted-error benchmark (`benchmark/planted-errors.mjs`): 17 planted errors and 10 clean controls through the real core functions with mocked Crossref and DataCite payloads. Catch rate 100 percent (17/17), false positive rate 0 percent (0/10). The harness itself was verified by mutating the compiled code seven ways: every mutation makes the benchmark fail and name the missed item. CI runs it after the tests.

4E docs, diagrams and this file: README, DEV.md, web/README.md, the icon set in `assets/`, the banner and three diagrams, all rendered from source HTML with the same Scholar palette as the site. The demo video is a separate 4E item: the 37 second terminal-first live demo sits at `assets/demo.mp4` (excluded from the npm tarball) and is published at https://youtu.be/njFT0Y03Gt8, embedded in the landing page demo section.

4F feedback items: item 1 (error handling on rate limits and quotas) was done under SORMI 4. Later feedback lands here as one line per item.

### Step 5: ship

npm publish `paperraid@1.0.0`, deploy `web/` to Vercel, then verify on a fresh machine: `npx -y paperraid` in Claude Code lists 8 tools and 10 prompts, and one real run produces a report.

## 5. Quality gates

- `npm test`: 180 tests across 16 files (`node --test dist/test/*.js`): unit tests, fuzz tests (random texts, random sessions, hostile payloads), invariants, and stdio MCP round trips through the real server.
- `npm run benchmark`: 17 planted errors (catch rate 100 percent), 10 clean controls (false positive rate 0 percent). Exits 1 on any miss or false positive, so CI uses it as a regression gate.
- Verify passes: every completed step gets a probe run that tries to break it, not just a test rerun.
- SORMI scans (Security, Optimisation, Responsiveness, Metadata, Industry standard code practices) after each big milestone: pass 1 (30 findings), pass 2 (7), pass 3 (12, web), pass 4 (7, whole project). Reports are in `.research/`.
- Rules from `AGENTS.md`, enforced every session: no em dashes anywhere, no invented API facts, no unmeasured claims, deterministic verdicts, no secrets in the repo, no step numbers in code comments, conventional commits, the hackathon is never mentioned in the shipped project.

## 6. Challenges and fixes

- Retraction data: a retracted work's own record often has an empty relation. Retraction notices have to be queried from the notice side (`filter=updates:<doi>`). That is how `check_references` finds them.
- Rate limits are real: OpenAlex keyless runs on a shared daily budget, arXiv allows one request every 3 seconds, Semantic Scholar 100 per 5 minutes. Caching under `~/.paperraid/cache/` and `Retry-After` handling (capped at 30 seconds) keep runs alive. A 429 now carries a one-line hint per host, for example "OpenAlex rate limited (HTTP 429): set PAPERRAID_OPENALEX_KEY to a free key for 10x the daily budget".
- Quote gate vs single words: a one-word quote proves nothing, so `record_finding` rejects anything shorter than a full phrase and rejects quotes that are not in the fetched text.
- Prompt injection surface: papers and API payloads are untrusted data. Every review persona prompt and every third-party tool output says so, and section names are flattened before they reach a prompt (a newline in a section name used to be able to add a line to a review prompt).
- MCP SDK input validation returns a tool error (`isError` with the zod message) instead of throwing; the probes were written against the real behavior.
- Lexical idea check with diacritics: tokens are NFKD normalised so "Café" and "cafe" match; null rows from OpenAlex sources are skipped.
- The benchmark had to prove it can fail: seven mutations of the compiled code (title mismatch, retraction flag, not-found status, quote gate, missing numbers list, newly_broken push, cited_not_listed) each make the benchmark exit 1 and name the missed item.
- Gotcha: the icon had to match the site. Gradients and neon looked wrong next to cream paper, ink and one rust accent, so the mark was redone as an ink R with a folded corner and a tick, on the Scholar palette.

## 7. Architecture at a glance

<img src="https://raw.githubusercontent.com/moayaan1911/paperraid/main/assets/diagram-architecture.png" alt="Architecture diagram" width="100%">

- `src/index.ts` boots the server on stdio; `src/server.ts` registers 8 tools and 10 prompts.
- Session state: `~/.paperraid/session.json` (claims, references, evidence rows, drafts with snapshots, prior work, venues, findings), cache under `~/.paperraid/cache/`, reports under `~/.paperraid/reports/<session_id>.md` and `.json`.
- Deterministic core: `src/core/` (load, check, evidence ladder, ledger gate, drafts compare, abstract numbers, prior work, venues, idea check, report).
- Sources: `src/sources/` (OpenAlex, Crossref, DataCite, DOAJ, Unpaywall, arXiv, PMC, Semantic Scholar).
- Prompts: `src/prompts/` (5 writing, 5 review personas).

## 8. Commands

```bash
npm install
npm run build        # tsc
npm test             # 180 tests (node --test dist/test/*.js)
npm run benchmark    # 17 planted errors, 10 clean controls
npm run test:coverage # node test coverage

cd web
npm run build        # landing page production build
npm run dev          # local dev server (owner runs servers, not the agent)
```

CI (`.github/workflows/ci.yml`): Node 22, `npm ci`, `npm run build`, `npm test`, `npm run benchmark`.

## 9. Secrets

None. PaperRaid needs no API key and the repo has no `.env`. Optional values (`PAPERRAID_EMAIL`, `PAPERRAID_OPENALEX_KEY`) belong in the environment or in the home directory file `~/.paperraid/.env`, never in the repo, a log or a report.

## 10. Roadmap

- Step 5: npm 1.0.0 publish, Vercel deploy, fresh install verify.
- Demo video: 37 second live demo at `assets/demo.mp4`, published at https://youtu.be/njFT0Y03Gt8.
- After ship: HTML report output, GitHub Action around the gate, more review personas.

## 11. Credits and AI use

Code, tests, docs, diagrams and the benchmark were written by Hermes Agent (Nous Research) running DeepSeek V4 Flash, from the owner's brief in `AGENTS.md`. The owner directed the scope, reviewed every result, ran all git commands, publishes and deploys. Research before every step was done with firecrawl against official docs. The same honesty applies to the product: every report PaperRaid writes ends with an AI use disclosure note built from the claim ledger.
