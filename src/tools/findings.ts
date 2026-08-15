import { mkdir, readFile, writeFile, rename, readdir } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import type { ReviewFinding } from "../personas/types.js";

export interface SessionPaper {
  title: string;
  pages: number;
  words: number;
  sections: string[];
}

export type Verdict = "Accept" | "Minor Revision" | "Major Revision" | "Reject";

export interface MetaVerdict {
  verdict: Verdict;
  /** 2-3 sentence editor summary */
  summary: string;
  /** Prioritized revision list, most impactful first (top 5) */
  revisionList: string[];
}

export interface ReviewSession {
  id: string;
  paper: SessionPaper | null;
  createdAt: string;
  updatedAt: string;
  /** findings per persona id */
  findings: Record<string, ReviewFinding[]>;
  meta: MetaVerdict | null;
}

function defaultDataDir(): string {
  return process.env.PAPERRAID_DATA_DIR ?? path.join(os.homedir(), ".paperraid");
}

function newSessionId(): string {
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 15);
  return `pr-${stamp}-${randomUUID().slice(0, 8)}`;
}

/**
 * JSON-backed session store. One JSON file per review session,
 * written atomically (temp file + rename). No server-side LLM logic here.
 */
export class FindingsStore {
  constructor(private readonly dataDir: string = defaultDataDir()) {}

  private fileFor(id: string): string {
    return path.join(this.dataDir, `${id}.json`);
  }

  private async write(session: ReviewSession): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    const file = this.fileFor(session.id);
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(session, null, 2), "utf8");
    await rename(tmp, file);
  }

  /** Create a new review session. */
  async createSession(paper?: SessionPaper): Promise<ReviewSession> {
    const now = new Date().toISOString();
    const session: ReviewSession = {
      id: newSessionId(),
      paper: paper ?? null,
      createdAt: now,
      updatedAt: now,
      findings: {},
      meta: null,
    };
    await this.write(session);
    return session;
  }

  /** Load a session by id. Throws if it does not exist. */
  async loadSession(id: string): Promise<ReviewSession> {
    const raw = await readFile(this.fileFor(id), "utf8");
    return JSON.parse(raw) as ReviewSession;
  }

  /** Replace (or set for the first time) the findings for one persona. */
  async saveFindings(
    id: string,
    persona: string,
    findings: ReviewFinding[]
  ): Promise<ReviewSession> {
    const session = await this.loadSession(id);
    session.findings[persona] = findings;
    session.updatedAt = new Date().toISOString();
    await this.write(session);
    return session;
  }

  /** Add a persona's findings to the existing list (append mode). */
  async appendFindings(
    id: string,
    persona: string,
    findings: ReviewFinding[]
  ): Promise<ReviewSession> {
    const session = await this.loadSession(id);
    const existing = session.findings[persona] ?? [];
    session.findings[persona] = [...existing, ...findings];
    session.updatedAt = new Date().toISOString();
    await this.write(session);
    return session;
  }

  /** Set the meta-reviewer verdict. */
  async setMeta(id: string, meta: MetaVerdict): Promise<ReviewSession> {
    const session = await this.loadSession(id);
    session.meta = meta;
    session.updatedAt = new Date().toISOString();
    await this.write(session);
    return session;
  }

  /** List all session ids, newest first. */
  async listSessions(): Promise<string[]> {
    await mkdir(this.dataDir, { recursive: true });
    const files = await readdir(this.dataDir);
    const ids = files
      .filter((f) => f.endsWith(".json") && !f.endsWith(".tmp"))
      .map((f) => f.replace(/\.json$/, ""));
    ids.sort().reverse();
    return ids;
  }
}
