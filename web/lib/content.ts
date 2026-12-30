/**
 * @notice Page content for the PaperRaid landing page: the loop, the eight tools, the five writing prompts and the per-agent install snippets (verified against each agent's documentation in Dec 2026).
 * @author moayaan.eth
 */

export const GITHUB_URL = "https://github.com/moayaan1911/paperraid";

export const YOUTUBE_URL = "https://youtu.be/njFT0Y03Gt8";

export const YOUTUBE_EMBED_URL = "https://www.youtube.com/embed/njFT0Y03Gt8";

export const INSTALL_COMMAND = "claude mcp add paperraid -- npx -y paperraid";

export const stats = [
  { value: "8", label: "MCP tools" },
  { value: "5", label: "writing prompts" },
  { value: "0", label: "API keys" },
  { value: "$0", label: "forever" },
];

export interface LoopStep {
  number: string;
  title: string;
  text: string;
  tools: string[];
}

export const loopSteps: LoopStep[] = [
  {
    number: "01",
    title: "Idea",
    text: "You write one paragraph. find_prior_work searches OpenAlex, Semantic Scholar and arXiv, merges and dedupes by DOI, and returns the closest real works with year and venue.",
    tools: ["find_prior_work"],
  },
  {
    number: "02",
    title: "Outline",
    text: "outline_paper turns the idea and the prior work into a section by section plan, with what each section has to prove.",
    tools: ["outline_paper"],
  },
  {
    number: "03",
    title: "Draft",
    text: "draft_section and draft_related_work write prose with citations attached. Every cited sentence is checked against a fetched passage before it is accepted: no passage, no pass, and the sentence is marked [UNVERIFIED].",
    tools: ["draft_section", "draft_related_work"],
  },
  {
    number: "04",
    title: "Load",
    text: "You save the .tex and .bib files. load_paper builds the claim-citation map, the sections and a new draft version.",
    tools: ["load_paper"],
  },
  {
    number: "05",
    title: "Verify references",
    text: "check_references resolves every reference against Crossref and DataCite and flags not found, retracted and metadata mismatch, plus cited but not listed.",
    tools: ["check_references"],
  },
  {
    number: "06",
    title: "Evidence",
    text: "fetch_evidence walks OpenAlex, Unpaywall, arXiv, PMC and Semantic Scholar for the passage that should support each claim. record_finding stores the verdict and rejects any quote that is not in the fetched text.",
    tools: ["fetch_evidence", "record_finding"],
  },
  {
    number: "07",
    title: "Compare",
    text: "Save draft 2 and compare_drafts shows what got fixed, what newly broke, what is still open, and any abstract number that appears nowhere in the body or tables.",
    tools: ["compare_drafts"],
  },
  {
    number: "08",
    title: "Revise",
    text: "revise_section pulls the flagged claims back. respond_to_reviewers answers real reviewer comments and points each reply at the evidence row that supports it.",
    tools: ["revise_section", "respond_to_reviewers"],
  },
  {
    number: "09",
    title: "Venue",
    text: "shortlist_venues ranks venues by topical fit with zero fee routes first: no APC open access, society journals and preprints. A deadline is shown only when it was verified.",
    tools: ["shortlist_venues"],
  },
  {
    number: "10",
    title: "Report",
    text: "generate_report writes one markdown and one JSON report and ends with an AI use disclosure note: what the agent drafted, how many cited sentences were verified, how many stayed unverified.",
    tools: ["generate_report"],
  },
];

export interface ToolRow {
  name: string;
  text: string;
  source: string;
}

export const tools: ToolRow[] = [
  {
    name: "load_paper",
    text: ".tex + .bib first, PDF fallback. Sentences, sections, references, the claim-citation map and a saved draft version.",
    source: "local",
  },
  {
    name: "check_references",
    text: "Every reference resolved: found, not found, retracted or metadata mismatch, plus in-text vs reference list.",
    source: "Crossref + DataCite",
  },
  {
    name: "fetch_evidence",
    text: "Fetches the passage that should support a claim: verbatim quote, URL, text hash.",
    source: "OpenAlex, Unpaywall, arXiv, PMC, Semantic Scholar",
  },
  {
    name: "record_finding",
    text: "Stores the verdict for a claim and rejects any quote that is not in the fetched text, so a guess cannot pass.",
    source: "local, over fetched text",
  },
  {
    name: "find_prior_work",
    text: "Closest real works to an idea paragraph or a title: DOI, year, venue, overlap note.",
    source: "OpenAlex + Semantic Scholar + arXiv",
  },
  {
    name: "compare_drafts",
    text: "Diff of two saved draft versions: fixed, newly broken, still open, new and unverified, plus the abstract number check.",
    source: "local",
  },
  {
    name: "shortlist_venues",
    text: "Venues by topical fit with zero fee routes first: no APC open access, society journals, preprints.",
    source: "OpenAlex sources + venue pages",
  },
  {
    name: "generate_report",
    text: "Builds the markdown and JSON session report (claims, evidence, references, prior work, findings, venues, drafts) with the AI-use disclosure note.",
    source: "local",
  },
];

export interface PromptRow {
  name: string;
  input: string;
  output: string;
}

export const prompts: PromptRow[] = [
  {
    name: "outline_paper",
    input: "Idea paragraph + prior work rows",
    output: "Section by section outline with what each section must prove",
  },
  {
    name: "draft_section",
    input: "Session + section name + evidence ledger",
    output: "Draft prose where every cited sentence has a ledger row",
  },
  {
    name: "draft_related_work",
    input: "Prior work rows + session",
    output: "Related work that cites only real fetched works with their DOI",
  },
  {
    name: "revise_section",
    input: "Session + section text + findings",
    output: "Rewrite with the flagged claims pulled back and verified citations added",
  },
  {
    name: "respond_to_reviewers",
    input: "Session + real reviewer comments",
    output: "Point by point reply, each one pointing at the evidence row",
  },
];

export interface InstallOption {
  id: string;
  name: string;
  target: string;
  code: string;
  note: string;
}

export const installs: InstallOption[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    target: "one command",
    code: INSTALL_COMMAND,
    note: "Run it in a terminal, then check the server with /mcp inside Claude Code.",
  },
  {
    id: "codex",
    name: "Codex",
    target: "~/.codex/config.toml",
    code: `[mcp_servers.paperraid]
command = "npx"
args = ["-y", "paperraid"]`,
    note: "Add the table to ~/.codex/config.toml (or a project scoped .codex/config.toml), then start a new Codex session.",
  },
  {
    id: "cursor",
    name: "Cursor",
    target: "~/.cursor/mcp.json",
    code: `{
  "mcpServers": {
    "paperraid": {
      "command": "npx",
      "args": ["-y", "paperraid"]
    }
  }
}`,
    note: "Put the entry in ~/.cursor/mcp.json for every project, or in .cursor/mcp.json for one project.",
  },
  {
    id: "hermes",
    name: "Hermes",
    target: "~/.hermes/config.yaml",
    code: `mcp_servers:
  paperraid:
    command: "npx"
    args: ["-y", "paperraid"]`,
    note: "Add the block under mcp_servers, then start a new session or run /reload mcp.",
  },
  {
    id: "opencode",
    name: "OpenCode",
    target: "opencode.json",
    code: `{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "paperraid": {
        "type": "local",
        "command": ["npx", "-y", "paperraid"]
      }
    }
  }
}`,
    note: "Add the mcp.servers entry to opencode.json. Servers connect automatically when the session starts.",
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    target: "OpenClaw CLI",
    code: `openclaw mcp add paperraid --command npx --arg -y --arg paperraid`,
    note: "Then check the connection with openclaw mcp doctor paperraid --probe.",
  },
];

export const ledgerExample = {
  claim: "Agents need a payment rail.",
  passage: "agents need a payment rail to settle machine to machine",
  verdict: "supported",
  hash: "eb05c57aff594a55d85899519cabadbead673a7ff5e654efc0783f05dff867df",
};
