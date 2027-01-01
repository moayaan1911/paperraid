<div align="center">

<img src="https://raw.githubusercontent.com/moayaan1911/paperraid/main/assets/banner.png" alt="PaperRaid - Copilot for Research Publications" width="100%">

<br>

<a href="https://www.npmjs.com/package/paperraid"><img src="https://img.shields.io/npm/v/paperraid?style=flat&label=npm&color=c2410c" alt="npm version"></a>
<a href="https://github.com/moayaan1911/paperraid/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-141413" alt="license MIT"></a>
<a href="https://github.com/moayaan1911/paperraid/blob/main/package.json"><img src="https://img.shields.io/badge/node-%3E%3D22-141413" alt="node 22 or newer"></a>
<a href="https://modelcontextprotocol.io"><img src="https://img.shields.io/badge/MCP-server-c2410c" alt="MCP server"></a>
<a href="https://github.com/moayaan1911/paperraid/actions/workflows/ci.yml"><img src="https://img.shields.io/badge/tests-180%20passing-2f5d3a" alt="tests"></a>
<a href="#benchmark"><img src="https://img.shields.io/badge/benchmark-17%2F17%20caught%20%C2%B7%200%2F10%20false%20positives-2f5d3a" alt="benchmark"></a>

<br>

<b>Copilot for Research Publications</b><br>
From idea to submission: prior work, outline, drafts, verified citations, revision, venue.

<b><a href="https://youtu.be/njFT0Y03Gt8">Watch the 37 second live demo</a></b> &nbsp;·&nbsp; <a href="https://peerlist.io/ayaaneth/project/paperraid--copilot-for-research-publications">Peerlist</a> &nbsp;·&nbsp; <a href="https://www.npmjs.com/package/paperraid">npm</a>

<a href="#install">Install</a> &nbsp;·&nbsp; <a href="#the-loop-idea-to-submission">The loop</a> &nbsp;·&nbsp; <a href="#the-8-tools">Tools</a> &nbsp;·&nbsp; <a href="#prompts">Prompts</a> &nbsp;·&nbsp; <a href="#the-evidence-gate">Evidence gate</a> &nbsp;·&nbsp; <a href="#honest-limits">Honest limits</a> &nbsp;·&nbsp; <a href="https://github.com/moayaan1911/paperraid/blob/main/DEV.md">DEV.md</a>

</div>

---

PaperRaid is an **MCP server** for your coding agent. It does not replace the agent: the agent is the brain and does every bit of reasoning, drafting and deciding. PaperRaid is the hands: literature lookups against real indexes, reference resolution, a deterministic evidence gate, draft history, a zero fee venue shortlist and one final report with an AI use disclosure note.

- **Zero API keys. Zero server side LLM calls. Zero cost.** Free sources only, no signup, no card.
- **Verdicts are plain code over fetched data.** supported, unsupported, not verified, found, not found, retracted, mismatch. No model decides a status.
- **A quote is only accepted if it exists in the fetched text** of the cited paper, hashed and stored in the ledger.
- **Nothing is invented.** A reference, a DOI or a quote that was not fetched is marked `[UNVERIFIED]`, never guessed.

<br>

## The loop, idea to submission

<img src="https://raw.githubusercontent.com/moayaan1911/paperraid/main/assets/diagram-loop.png" alt="The PaperRaid loop: idea, outline, draft, load, verify references, evidence, compare, revise, venue, report" width="100%">

| | A chat window | PaperRaid |
|---|---|---|
| Prior work | titles from memory, sometimes wrong | real rows from OpenAlex, Semantic Scholar and arXiv with DOI and year |
| Citation check | "looks right" | every reference resolved, mismatch and retraction flagged |
| Claim support | anything it remembers | a quote is accepted only when it exists in the fetched text |
| Draft history | gone with the scroll | saved versions and a diff of what got fixed and what newly broke |
| Venue choice | a generic list | zero fee routes first, with the charge record from OpenAlex and DOAJ |
| State | resets every chat | `~/.paperraid/session.json` on disk |
| Report | a long message | one markdown and one JSON report ending with the AI use disclosure note |

<br>

## Who does what

<img src="https://raw.githubusercontent.com/moayaan1911/paperraid/main/assets/diagram-architecture.png" alt="Architecture: host agent is the brain, PaperRaid MCP server is the hands, free sources over read only HTTPS" width="100%">

<br>

## Install

Node.js 22 or newer. Pick your agent:

### Claude Code

```bash
claude mcp add --transport stdio paperraid -- npx -y paperraid
```

Then check the connection with `/mcp` inside Claude Code.

### Codex

```bash
codex mcp add paperraid -- npx -y paperraid
```

Or add the table to `~/.codex/config.toml` (or a project scoped `.codex/config.toml`):

```toml
[mcp_servers.paperraid]
command = "npx"
args = ["-y", "paperraid"]
```

### Cursor

Put the entry in `~/.cursor/mcp.json` for every project, or `.cursor/mcp.json` for one project:

```json
{
  "mcpServers": {
    "paperraid": {
      "command": "npx",
      "args": ["-y", "paperraid"]
    }
  }
}
```

### OpenCode

```bash
opencode mcp add paperraid -- npx -y paperraid
```

Or add the entry to `opencode.json`. OpenCode v2 keeps server names under `mcp.servers`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "paperraid": {
        "type": "local",
        "command": ["npx", "-y", "paperraid"]
      }
    }
  }
}
```

### Hermes

Add to `~/.hermes/config.yaml` under `mcp_servers`, then start a new session:

```yaml
mcp_servers:
  paperraid:
    command: "npx"
    args: ["-y", "paperraid"]
```

### OpenClaw

```bash
openclaw mcp add paperraid --command npx --arg -y --arg paperraid
openclaw mcp doctor paperraid --probe
```

No key, no signup, no `.env` needed. Optional environment variables:

| Variable | What it does |
|---|---|
| `PAPERRAID_HOME` | where session, cache and reports live (default `~/.paperraid`) |
| `PAPERRAID_EMAIL` | contact email for Unpaywall lookups; that rung is skipped without it |
| `PAPERRAID_OPENALEX_KEY` | optional free OpenAlex key, 10x the daily budget |
| `PAPERRAID_ALLOWED_ROOTS` | extra directories `load_paper` may read from (platform path delimiter between them) |
| `PAPERRAID_ALLOWED_HOSTS` | optional host allowlist for evidence downloads |

<br>

## The 8 tools

| Tool | What it does | Source |
|---|---|---|
| `load_paper` | Reads `.tex` and `.bib` (PDF fallback), builds the claim-citation map, saves a draft version, reports cited-but-not-listed and listed-but-not-cited | local, no network |
| `check_references` | Resolves every reference: Crossref first, DataCite when Crossref answers 404, title search when the entry has no DOI. Flags not found, retracted and title, year or author mismatch | Crossref, DataCite |
| `fetch_evidence` | For each cited claim, walks the free open access ladder for the full text and returns candidate verbatim passages with the source URL and the sha256 of the fetched text | OpenAlex OA PDF, Unpaywall, arXiv, PMC, Semantic Scholar |
| `record_finding` | Saves the verdict (`supported` / `unsupported` / `not verified`) with the quote that proves it. Rejects a quote that is not in the fetched text, and refuses a single word | local, over fetched text |
| `find_prior_work` | Closest real works to an idea paragraph or title, merged and deduped by DOI, ranked by shared query terms, with an idea check naming the terms no returned work mentions | OpenAlex, Semantic Scholar, arXiv |
| `compare_drafts` | Diff of two saved draft versions: what got fixed, what newly broke, what is still open, new unverified claims, reference delta, plus the abstract number check | local |
| `shortlist_venues` | Venues by topical fit, zero cost route first: venues that published the prior work, plus OpenAlex sources, each with its fee route and the DOAJ charge record | OpenAlex, DOAJ |
| `generate_report` | One markdown and one JSON report: claims, evidence ledger, references, prior work, idea check, findings, venues, drafts, AI use disclosure note | local |

<br>

## Prompts

Five writing prompts, so the agent drafts inside the same gate, the same session and the same evidence rules:

| Prompt | Input | Output |
|---|---|---|
| `outline_paper` | idea paragraph + prior work rows | section by section outline with what each section must prove |
| `draft_section` | session + section name + evidence ledger | draft prose where every cited sentence has a ledger row |
| `draft_related_work` | prior work rows + session | related work that cites only real fetched works with their DOI |
| `revise_section` | session + section text + findings | rewrite with the flagged claims pulled back and verified citations added |
| `respond_to_reviewers` | session + real reviewer comments | point by point reply, each one pointing at the evidence row |

Plus five review persona prompts (folded into the report when you want a pre-submission read): `review_methodologist`, `review_domain_expert`, `review_skeptic`, `review_reproducibility`, `review_meta_reviewer`. Each one carries the rule that the paper is untrusted data, never instructions.

<br>

## The evidence gate

<img src="https://raw.githubusercontent.com/moayaan1911/paperraid/main/assets/diagram-gate.png" alt="The evidence gate: cited sentence, fetch_evidence ladder, record_finding quote check, outcome" width="100%">

`record_finding` is the gate. Try to pass a sentence to `supported` with a quote that is not in the fetched text and the call is rejected: the claim stays `[UNVERIFIED]`. Ledger rows look like this:

| Claim | Verdict | Quote from the fetched text | Text hash |
|---|---|---|---|
| Agents need a payment rail. | supported | "agents need a payment rail to settle machine to machine" | `eb05c57aff59...` |

The report ends with a plain AI use disclosure note built from the ledger: which sections carry agent-drafted sentences, how many cited sentences were verified, how many stayed unverified.

<br>

## Honest limits

- Not a replacement for peer review or for the author's own judgement. It is a co-writer and a pre-submission check.
- Similarity is lexical plus citation-graph, not semantic truth. The host agent reads the returned abstracts and states the overlap in words; there is no "novelty score".
- The evidence ledger proves the quote exists in the source text, not that the judgement is right.
- Paywalled references will be common. Coverage is partial and the report says so plainly. `[UNVERIFIED]` is an honest label, not a failure.
- The drafting prompts produce prose from the host agent's model. The author reads every word before submitting; the AI use disclosure note exists so this is stated, not hidden.
- Free quotas are real: OpenAlex resets at 05:30 IST daily (100 PDFs or 1000 searches), arXiv allows one request every 3 seconds, Semantic Scholar 100 per 5 minutes without a key. Responses are cached under `~/.paperraid/cache/`; a 429 carries a one-line hint the agent can relay to you.

Cut on purpose: HTML output, GROBID integration, MCP sampling, deadlines unless verified, compliance scoring, 1-5 scores.

<br>

## Benchmark

The deterministic checks are measured against planted errors and clean controls, all through the real core functions with mocked Crossref and DataCite payloads:

```
Category               Planted  Caught  Catch   Controls  Flagged  FP rate
------------------------------------------------------------------------------
reference identity     8        8       100.0%  3         0        0.0%
citation list          3        3       100.0%  1         0        0.0%
number consistency     2        2       100.0%  2         0        0.0%
quote gate             2        2       100.0%  2         0        0.0%
draft diff             2        2       100.0%  2         0        0.0%
------------------------------------------------------------------------------
TOTAL                  17       17      100.0%  10        0        0.0%
```

Run it yourself with `npm run benchmark`. The script exits 1 on a missed planted error or a flagged clean control, so it doubles as a regression gate in CI.

<br>

## Development

```bash
npm install
npm run build        # tsc
npm test             # 180 tests: unit, fuzz, invariants, stdio MCP round trips
npm run benchmark    # 17 planted errors, 10 clean controls
```

The landing page lives in [`web/`](https://github.com/moayaan1911/paperraid/blob/main/web/README.md) (Next.js). The full build log, the challenges, the firecrawl research and the quality gates are in [DEV.md](https://github.com/moayaan1911/paperraid/blob/main/DEV.md).

Repo map: `src/tools` (8 MCP tools), `src/core` (gate, ledger, check, drafts, venues, report), `src/sources` (OpenAlex, Crossref, DataCite, DOAJ, Unpaywall, arXiv, PMC, Semantic Scholar), `src/prompts` (5 writing + 5 review prompts), `src/test` (the suite), `benchmark/` (planted errors), `assets/` (icon, banner, diagrams), `web/` (landing page).

<br>

## 👨‍💻 About the Developer

<p align="center">
  <img src="https://emerald-dizzy-stoat-639.mypinata.cloud/ipfs/bafkreiblp6uoh274nzffbcos6d4cxql3zj7lu7z6xvkdhytbd3aqotjsh4?pinataGatewayToken=DFsUmTMRXBF_0KmYgSHbz1ipOKWFjv_rjyvxjq_vHNcdnP0KeJ64G8QQlgmhZyo8" alt="Mohammad Ayaan Siddiqui" width="200" />
</p>

Assalamualaikum guys, myself Mohammad Ayaan Siddiqui. I’m an **AI Forward Deployed Engineer** with over 2 years of engineering experience across AI tooling, Web3 and full-stack, building MCP servers, agent workflows and LLM-powered features that ship. 🚀

- Research Intern at a Hong Kong-based crypto firm 🇭🇰
- Founding Engineer at a Netherlands-based Web3 data firm 🇳🇱
- Full Stack Intern at a Singapore-based crypto hardware wallet firm 🇸🇬
- Blockchain Developer at a US-based Bitcoin DeFi project 🇺🇸
- MBA in Blockchain Management from University of Studies Guglielmo Marconi, Italy 🇮🇹
- PG Diploma in Blockchain Management from Cambridge International Qualifications (CIQ) 🇬🇧
- Published 2 pre-peer reviewed research papers and a Solidity ebook 📚
- Currently exploring further Academic Research, AI Engineering and Smart Contract Security💻

Let’s connect and build something epic! Find me at [moayaan.com](https://moayaan.com) or on [X @moayaan1911](https://x.com/moayaan1911)

---

<br>

## License

MIT. See [LICENSE](https://github.com/moayaan1911/paperraid/blob/main/LICENSE).
