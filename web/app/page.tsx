import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { InstallTabs } from "@/components/install-tabs";
import { LogoMark } from "@/components/logo";
import { ExternalLink, Github, Info, Scale } from "lucide-react";
import { GITHUB_URL, INSTALL_COMMAND, YOUTUBE_EMBED_URL, YOUTUBE_URL, ledgerExample, loopSteps, prompts, stats, tools } from "@/lib/content";

const LICENSE_URL = "https://github.com/moayaan1911/paperraid/blob/main/LICENSE";

const NAV_LINKS = [
  { href: "#loop", label: "Loop" },
  { href: "#tools", label: "Tools" },
  { href: "#prompts", label: "Prompts" },
  { href: "#ledger", label: "Ledger" },
  { href: "#install", label: "Install" },
  { href: "#demo", label: "Demo" },
];

const JSON_LD = [
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "PaperRaid",
    description:
      "Copilot for Research Publications. An MCP server that takes a paper from idea to submission: prior work, outline, drafts, verified citations, revision, venue.",
    url: "https://paperraid.vercel.app",
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Any",
    softwareVersion: "1.0.1",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    license: LICENSE_URL,
    downloadUrl: "https://www.npmjs.com/package/paperraid",
    codeRepository: GITHUB_URL,
    programmingLanguage: "TypeScript",
    runtimePlatform: "Node.js 22 or newer",
    screenshot: "https://paperraid.vercel.app/og.png",
    featureList: tools.map((tool) => tool.name),
    author: { "@type": "Person", name: "MD Ayaan Siddiqui", url: "https://moayaan.com" },
    sameAs: [
      "https://github.com/moayaan1911/paperraid",
      "https://www.npmjs.com/package/paperraid",
      "https://youtu.be/njFT0Y03Gt8",
    ],
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "PaperRaid",
    url: "https://paperraid.vercel.app",
    description:
      "PaperRaid is an MCP server that turns a coding agent into a research co-pilot: prior work, drafts, verified citations, evidence ledger, venue shortlist, submission report.",
    inLanguage: "en",
    author: { "@type": "Person", name: "MD Ayaan Siddiqui", url: "https://moayaan.com" },
  },
];

export default function Home() {
  return (
    <div id="top" className="min-h-screen bg-paper text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:border focus:border-ink focus:bg-paper focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <Hero />
        <StatsStrip />
        <LoopSection />
        <ToolsSection />
        <PromptsSection />
        <LedgerSection />
        <InstallSection />
        <DemoSection />
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
    </div>
  );
}

function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-rule/80 bg-paper/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-5 sm:px-8">
        <a href="#top" className="flex items-center gap-2.5">
          <LogoMark className="h-7 w-7" />
          <span className="font-serif text-2xl leading-none tracking-tight">PaperRaid</span>
        </a>
        <nav aria-label="Sections" className="hidden items-center gap-7 text-sm text-ink-2 md:flex">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="transition-colors hover:text-ink">
              {link.label}
            </a>
          ))}
        </nav>
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-rule px-3 py-1.5 text-sm text-ink-2 transition-colors hover:border-ink hover:text-ink"
        >
          <Github className="h-4 w-4" aria-hidden="true" />
          GitHub
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </header>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-accent">{children}</p>;
}

function Hero() {
  return (
    <section className="paper-field border-b border-rule">
      <div className="mx-auto grid max-w-6xl gap-14 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:pb-28 lg:pt-24">
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-accent">
            MCP server · zero API keys · zero cost
          </p>
          <h1 className="mt-5 font-serif text-6xl leading-[0.95] tracking-tight sm:text-7xl lg:text-[5.5rem]">
            PaperRaid
          </h1>
          <p className="mt-3 font-serif text-2xl italic text-ink-2 sm:text-3xl">Copilot for Research Publications</p>
          <p className="mt-6 max-w-xl text-base leading-7 text-ink-2 sm:text-lg">
            From idea to submission: prior work, outline, drafts, verified citations, revision, venue.
          </p>

          <div className="mt-8 max-w-xl overflow-hidden rounded-xl border border-rule bg-white/60">
            <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Install in Claude Code</span>
              <CopyButton text={INSTALL_COMMAND} />
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words px-4 py-4 font-mono text-[13px] leading-6 sm:whitespace-pre sm:text-sm">
              <code>{INSTALL_COMMAND}</code>
            </pre>
          </div>
          <p className="mt-3 text-sm text-ink-3">
            Also works in Codex, Cursor, Hermes, OpenCode and OpenClaw.{" "}
            <a href="#install" className="underline decoration-accent/50 underline-offset-4 hover:decoration-accent">
              All install options
            </a>
          </p>
        </div>

        <HeroLedgerCard />
      </div>
    </section>
  );
}

function HeroLedgerCard() {
  return (
    <figure className="min-w-0 rounded-2xl border border-rule bg-paper p-6 shadow-[0_1px_0_rgba(20,20,19,0.05),0_28px_50px_-32px_rgba(20,20,19,0.45)] sm:p-8">
      <figcaption className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">
        <span>Evidence ledger</span>
        <span>one claim</span>
      </figcaption>
      <div className="mt-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Claim</p>
        <p className="mt-1 text-lg leading-7">{ledgerExample.claim}</p>
      </div>
      <div className="mt-6 border-l-2 border-accent pl-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Quote from the fetched text</p>
        <p className="mt-1 font-serif text-xl italic leading-8">{`\u201c${ledgerExample.passage}\u201d`}</p>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
        <span className="inline-flex items-center rounded-full border border-moss/30 bg-moss/10 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-moss">
          {ledgerExample.verdict}
        </span>
        <span className="font-mono text-[10px] text-ink-3">sha256 {ledgerExample.hash.slice(0, 12)}</span>
      </div>
    </figure>
  );
}

function StatsStrip() {
  return (
    <section aria-label="At a glance" className="border-b border-rule">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid grid-cols-2 gap-px border-x border-rule bg-rule sm:grid-cols-4">
          {stats.map((item) => (
            <div key={item.label} className="bg-paper px-5 py-7 text-center">
              <p className="font-serif text-4xl leading-none sm:text-5xl">{item.value}</p>
              <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">{item.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function LoopSection() {
  return (
    <section id="loop" className="border-b border-rule">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <Eyebrow>01 · The loop</Eyebrow>
        <h2 className="mt-3 max-w-3xl text-balance font-serif text-4xl leading-tight sm:text-5xl">
          From idea to submission, in one session
        </h2>
        <p className="mt-4 max-w-2xl text-ink-2">
          Ten steps a chat window cannot keep in one place: prior work, outline, drafts, a claim-citation map, the
          evidence ledger, the draft diff, the venue list and the report.
        </p>

        <ol className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2">
          {loopSteps.map((step) => (
            <li key={step.number} className="grid grid-cols-[3.25rem_1fr] gap-4 border-t border-rule pt-6">
              <span className="step-number text-4xl text-accent">{step.number}</span>
              <div>
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink-2">{step.text}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {step.tools.map((tool) => (
                    <code
                      key={tool}
                      className="rounded-md border border-rule bg-paper px-2 py-1 font-mono text-[11px] text-ink-2"
                    >
                      {tool}
                    </code>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function ToolsSection() {
  return (
    <section id="tools" className="border-b border-rule">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <Eyebrow>02 · Eight tools</Eyebrow>
        <h2 className="mt-3 max-w-3xl text-balance font-serif text-4xl leading-tight sm:text-5xl">
          Every row comes from live data or persistent state
        </h2>
        <p className="mt-4 max-w-2xl text-ink-2">
          No tool calls a model. Each one either reads a live source (Crossref, DataCite, OpenAlex, arXiv, Unpaywall,
          PMC, Semantic Scholar) or writes to the session ledger under ~/.paperraid/sessions.
        </p>

        <div className="mt-10 overflow-hidden rounded-xl border border-rule bg-white/50">
          <table className="hidden w-full text-left text-sm md:table">
            <thead className="border-b border-rule bg-paper-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">
              <tr>
                <th className="w-14 px-5 py-3 font-medium">#</th>
                <th className="px-3 py-3 font-medium">Tool</th>
                <th className="px-3 py-3 font-medium">What it does</th>
                <th className="px-5 py-3 font-medium">Live data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {tools.map((tool, index) => (
                <tr key={tool.name} className="align-top">
                  <td className="px-5 py-4 font-mono text-xs text-ink-3">{String(index + 1).padStart(2, "0")}</td>
                  <td className="whitespace-nowrap px-3 py-4">
                    <code className="font-mono text-[13px] text-accent-2">{tool.name}</code>
                  </td>
                  <td className="px-3 py-4 leading-6 text-ink-2">{tool.text}</td>
                  <td className="px-5 py-4 text-xs leading-5 text-ink-3">{tool.source}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="divide-y divide-rule md:hidden">
            {tools.map((tool, index) => (
              <li key={tool.name} className="px-5 py-5">
                <div className="flex items-baseline justify-between gap-4">
                  <code className="font-mono text-[13px] text-accent-2">{tool.name}</code>
                  <span className="font-mono text-[11px] text-ink-3">{String(index + 1).padStart(2, "0")}</span>
                </div>
                <p className="mt-2 text-sm leading-6 text-ink-2">{tool.text}</p>
                <p className="mt-2 text-xs leading-5 text-ink-3">{tool.source}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function PromptsSection() {
  return (
    <section id="prompts" className="border-b border-rule bg-paper-2/50">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <Eyebrow>03 · Five writing prompts</Eyebrow>
        <h2 className="mt-3 max-w-3xl text-balance font-serif text-4xl leading-tight sm:text-5xl">
          The writing happens in your agent, with your session data attached
        </h2>
        <p className="mt-4 max-w-2xl text-ink-2">
          Prompts are templates, not a model call: they carry the rules and the session rows to the host agent, which
          writes the prose. Every cited sentence has to pass the gate before it is accepted.
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {prompts.map((prompt) => (
            <article key={prompt.name} className="flex flex-col rounded-xl border border-rule bg-paper p-5">
              <code className="font-mono text-[13px] text-accent-2">{prompt.name}</code>
              <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">In</p>
              <p className="mt-1 text-sm leading-6 text-ink-2">{prompt.input}</p>
              <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">Out</p>
              <p className="mt-1 text-sm leading-6 text-ink-2">{prompt.output}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function LedgerSection() {
  return (
    <section id="ledger" className="border-b border-rule">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <Eyebrow>04 · The evidence ledger</Eyebrow>
        <h2 className="mt-3 max-w-3xl text-balance font-serif text-4xl leading-tight sm:text-5xl">
          A claim, the fetched quote, a verdict, a hash
        </h2>
        <p className="mt-4 max-w-2xl text-ink-2">
          The ledger is the artifact a chat window cannot produce: one row per claim and citation pair, with the
          verbatim passage from the source and a hash of the fetched text. The server accepts a quote only when it
          actually appears in that text.
        </p>

        <div className="mt-10 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <caption className="caption-top pb-3 text-left font-serif text-sm italic text-ink-3">
              Table 1. One row of the evidence ledger: claim, quote, verdict.
            </caption>
            <thead>
              <tr className="border-y border-ink font-mono text-[10px] uppercase tracking-[0.2em] text-ink-3">
                <th className="py-2 pr-5 font-medium">Claim</th>
                <th className="py-2 pr-5 font-medium">Quote from the fetched text</th>
                <th className="py-2 font-medium">Verdict</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-rule align-top">
                <td className="py-4 pr-5 leading-6">{ledgerExample.claim}</td>
                <td className="py-4 pr-5 font-serif text-base italic leading-7">
                  {`\u201c${ledgerExample.passage}\u201d`}
                </td>
                <td className="py-4 font-mono text-xs text-moss">{ledgerExample.verdict}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 break-all font-mono text-[11px] leading-5 text-ink-3">
          text hash sha256 {ledgerExample.hash}
        </p>

        <ul className="mt-8 grid max-w-3xl gap-3 text-sm leading-6 text-ink-2">
          <li className="border-l-2 border-rule pl-4">
            A quote that is not in the fetched text is rejected, so a plausible guess cannot pass as evidence.
          </li>
          <li className="border-l-2 border-rule pl-4">
            A sentence with no supporting passage stays in the draft, marked [UNVERIFIED].
          </li>
          <li className="border-l-2 border-rule pl-4">
            Verdicts are plain code over fetched data, never a model opinion. The hard limit: a ledger proves the
            quote exists, not that the judgement is right.
          </li>
          <li className="border-l-2 border-rule pl-4">
            The report ends with an AI use disclosure note: what the agent drafted, how many cited sentences were
            verified, how many stayed unverified.
          </li>
        </ul>
      </div>
    </section>
  );
}

function InstallSection() {
  return (
    <section id="install" className="border-b border-rule bg-paper-2/50">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <Eyebrow>05 · Install</Eyebrow>
        <h2 className="mt-3 max-w-3xl text-balance font-serif text-4xl leading-tight sm:text-5xl">
          One server, six agents, no account
        </h2>
        <p className="mt-4 max-w-2xl text-ink-2">
          PaperRaid is an MCP server your agent starts over stdio with npx. Nothing is uploaded and no model is
          called on the server side. Pick your agent:
        </p>

        <div className="mt-10">
          <InstallTabs />
        </div>

        <div className="mt-10 grid gap-4 border-t border-rule pt-8 text-sm text-ink-2 sm:grid-cols-3">
          <p>
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink-3">Sessions</span>
            <br />
            Saved as JSON under ~/.paperraid/sessions, one file per session.
          </p>
          <p>
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink-3">Budget</span>
            <br />
            Free sources only. Set PAPERRAID_OPENALEX_KEY to a free OpenAlex key for a higher daily budget.
          </p>
          <p>
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink-3">Scope</span>
            <br />
            8 tools, 5 writing prompts. No CLI, no telemetry.
          </p>
        </div>
      </div>
    </section>
  );
}

function DemoSection() {
  return (
    <section id="demo">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <Eyebrow>06 · Demo</Eyebrow>
        <h2 className="mt-3 max-w-3xl text-balance font-serif text-4xl leading-tight sm:text-5xl">
          One run, from an idea paragraph to the report
        </h2>
        <p className="mt-4 max-w-2xl text-ink-2">
          A 37 second live demo inside a real terminal session: one command to install, prior work with an idea
          check, load and check a LaTeX paper, the evidence gate, and the report.
        </p>
        <div className="mt-10 overflow-hidden rounded-2xl border border-rule bg-paper-2/40">
          <iframe
            src={YOUTUBE_EMBED_URL}
            title="PaperRaid - Copilot for Research Publications, 37 second live demo"
            className="aspect-video w-full"
            loading="lazy"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
        <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-3">
          <a
            href={YOUTUBE_URL}
            target="_blank"
            rel="noreferrer"
            className="cursor-pointer underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
          >
            Watch on YouTube
          </a>
        </p>
      </div>
    </section>
  );
}

function EthMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true" focusable="false">
      <path d="M12 2.2 5.6 12.4 12 16.2l6.4-3.8L12 2.2Z" fill="currentColor" opacity="0.85" />
      <path d="M12 17.4 5.6 13.6 12 21.8l6.4-8.2L12 17.4Z" fill="currentColor" opacity="0.6" />
    </svg>
  );
}

function SiteFooter() {
  return (
    <footer className="border-t border-rule">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-12 sm:px-8 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <LogoMark className="h-7 w-7" />
            <span className="font-serif text-2xl leading-none">PaperRaid</span>
          </div>
          <p className="mt-3 flex max-w-md items-start gap-2 text-xs italic leading-5 text-ink-3">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Not a replacement for peer review. The ledger proves a quote exists in the fetched source; it does not
              prove the judgement is right.
            </span>
          </p>
        </div>
        <div className="flex flex-col gap-3 text-sm text-ink-2 md:items-end">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 underline decoration-rule underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
            >
              <Github className="h-4 w-4" aria-hidden="true" />
              GitHub
            </a>
            <a
              href={LICENSE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-ink-3 underline decoration-rule underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
            >
              <Scale className="h-4 w-4" aria-hidden="true" />
              MIT License
            </a>
            <span className="text-ink-3">Zero API keys, zero cost</span>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs text-ink-3">
            Built by
            <a
              href="https://moayaan.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
            >
              <EthMark />
              moayaan.eth
              <EthMark />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
