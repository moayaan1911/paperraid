# PaperRaid landing page

The landing page for [PaperRaid](../README.md): a single static page that explains the MCP server, the 10 step loop, the 8 tools, the 5 writing prompts, the evidence ledger example and the install commands for each host agent.

Live at [paperraid.vercel.app](https://paperraid.vercel.app).

## Stack

| Piece | Version |
|---|---|
| Next.js (App Router) | 16.5.3 |
| React | 19.3.1 |
| Tailwind CSS | 4.3.3 (`@tailwindcss/turbopack`) |
| TypeScript | 5 |
| Fonts | `next/font/google`: Instrument Serif (display), Inter (body), JetBrains Mono (code) |

No database, no API routes, no client side data fetching. Everything is static and content comes from one file: `lib/content.ts`.

## Commands

```bash
npm install
npm run dev      # local dev server, http://localhost:3000
npm run build    # production build
npm start        # serve the production build
npm run lint     # eslint
```

The owner runs dev servers and deploys; the agent only builds.

## Theme

Scholar theme: warm paper, ink, one burnt orange accent. Tokens live in `app/globals.css` under `@theme inline` and nothing else uses raw hex values:

| Token | Value | Used for |
|---|---|---|
| `--color-paper` | `#f7f4ee` | page background |
| `--color-paper-2` | `#f1ece1` | soft surfaces |
| `--color-ink` | `#141413` | headings and body text |
| `--color-ink-2` | `#3b3831` | secondary text |
| `--color-ink-3` | `#6f695c` | muted labels |
| `--color-rule` / `--color-rule-2` | `#d8d1c1` / `#e7e1d4` | borders and hairlines |
| `--color-accent` / `--color-accent-2` | `#c2410c` / `#9a3412` | one accent: links, rules, highlights |
| `--color-moss` | `#2f5d3a` | "supported" style status |

`.paper-field` is the faint dotted paper grain behind the hero. Focus rings use the accent colour. `prefers-reduced-motion` is respected.

## Project map

| Path | What it is |
|---|---|
| `app/page.tsx` | the page: header, hero (install box + copy button + evidence ledger card), stats strip, loop, tools table, prompts, ledger section, install tabs, demo section, footer, JSON-LD |
| `app/layout.tsx` | metadata, Open Graph and Twitter cards, `metadataBase`, fonts, viewport |
| `app/globals.css` | Tailwind import plus the Scholar theme tokens and helpers |
| `app/manifest.ts` | web app manifest (name, colours, icon-192 and icon-512) |
| `app/robots.ts`, `app/sitemap.ts` | crawler routes |
| `app/not-found.tsx` | 404 page |
| `app/icon.png`, `app/apple-icon.png` | favicon and the 180 px opaque apple touch icon |
| `lib/content.ts` | every string on the page: stats, loop steps, tools, prompts, install options, ledger example |
| `components/copy-button.tsx` | copy to clipboard button used in the install box |
| `components/install-tabs.tsx` | client tabs for Claude Code, Codex, Cursor, Hermes, OpenCode, OpenClaw |
| `components/logo.tsx` | inline logo mark |
| `public/og.png` | static 1200x630 Open Graph card |
| `public/icon-192.png`, `public/icon-512.png` | manifest icons (cream rounded tile with the R mark) |
| `public/llms.txt` | plain text summary for AI crawlers (8 tools, 10 prompts, install lines) |
| `next.config.ts` | security headers (`nosniff`, `X-Frame-Options DENY`, referrer policy, permissions policy, HSTS), `poweredByHeader: false`, turbopack CSS loader |

## Editing content

All copy lives in `lib/content.ts`:

- `stats`: the four numbers in the strip (`8 MCP tools`, `5 writing prompts`, `0 API keys`, `$0 forever`)
- `loopSteps`: the 10 step loop
- `tools`: the 8 MCP tools with one line each
- `prompts`: the 5 writing prompts (input and output)
- `installs`: install tabs per host (id, name, target, code, note)
- `ledgerExample`: the evidence ledger example (claim, passage, verdict, hash)
- `INSTALL_COMMAND`, `GITHUB_URL`, `SITE`

If you change the number of tools or prompts, change it in the same commit in `lib/content.ts`, `public/llms.txt`, `public/og.png` and the root README.

## Icons and images

The R monogram comes from `../assets/`:

- `assets/icon.png` is the 1024 px transparent master
- `assets/icons/icon-<size>.png` is the tight padded set (16 to 1024, transparent PNG plus JPG on white)
- `web/app/icon.png` is the 512 px favicon source
- `web/app/apple-icon.png` is the 180 px opaque cream touch icon (iOS applies its own mask)
- `web/public/icon-192.png` and `icon-512.png` are the manifest icons (cream rounded tile)

Diagrams used in the root README (banner, loop, architecture, evidence gate) live in `assets/` too, and their HTML sources are in `.research/` (gitignored).

## Deploy

Vercel, root directory `web` (the repo root has no Next config). Push to `main` and Vercel builds `web/`; or run `vercel --cwd web` with the Vercel CLI. Set nothing in the environment: the page needs no keys.

## Notes

- The hero numbers and every claim on the page mirror the root README and the real code. Do not add a number the repo did not measure.
- The demo section embeds the 37 second live demo from YouTube (https://youtu.be/njFT0Y03Gt8); the URL and embed URL live in `lib/content.ts` (`YOUTUBE_URL`, `YOUTUBE_EMBED_URL`).
- The 1200x630 `public/og.png` was regenerated for the new R icon and the 8 tool count.
- `lucide-react` is pinned to 0.544.0 because newer releases removed brand icons (no `Github` export). Header and footer icons come from it: Github, ExternalLink, Scale (MIT License), Info (disclaimer).
