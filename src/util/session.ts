/**
 * @notice Session store for PaperRaid: one JSON file per session under ~/.paperraid/sessions/<id>.json. Session ids are validated before they become a file name, saved files are validated on load, and writes go through a temp file so a crash cannot leave half a session behind.
 * @author moayaan.eth
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createSession, SessionSchema, type Session } from "../types/session.js";
import { paperraidHome } from "./cache.js";

const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/**
 * Whether a string is a safe session id: letters, digits, dot, dash, underscore only, 64 chars at most.
 *
 * @param id Candidate session id.
 * @returns True when the id can be used as a file name.
 */
export function isValidSessionId(id: string): boolean {
  return SESSION_ID_PATTERN.test(id);
}

/**
 * Directory that holds session JSON files.
 */
export function sessionsDir(): string {
  return path.join(paperraidHome(), "sessions");
}

/**
 * File path for one session id. The id is checked against an allowlist pattern and the resolved path must still sit inside the sessions directory.
 *
 * @param id Session id.
 * @returns Absolute path to the session JSON file.
 * @throws Error when the id is not a safe file name.
 */
export function sessionPath(id: string): string {
  if (!isValidSessionId(id)) {
    throw new Error(`invalid session id "${id}": use letters, digits, dot, dash or underscore, 64 characters at most`);
  }
  const base = path.resolve(sessionsDir());
  const target = path.resolve(base, `${id}.json`);
  const rel = path.relative(base, target);
  if (rel.length === 0 || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel) || rel.includes(path.sep)) {
    throw new Error(`invalid session id "${id}": it resolves outside the sessions directory`);
  }
  return target;
}

/**
 * Load a session from disk, or create an empty one when it does not exist.
 *
 * @param id Session id.
 * @param title Optional title used when the session is created.
 * @returns The session object.
 * @throws Error when the file exists but does not match the session schema.
 */
export function loadOrCreateSession(id: string, title = ""): Session {
  const file = sessionPath(id);
  if (!existsSync(file)) return createSession(id, title);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`session file ${file} is not valid JSON: ${message}`);
  }
  const parsed = SessionSchema.safeParse({ ...(raw as Record<string, unknown>), id });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue ? `${issue.path.join(".") || "session"}: ${issue.message}` : "unknown shape";
    throw new Error(`session file ${file} is not valid: ${where}`);
  }
  const session = parsed.data as Session;
  if (!session.title && title) session.title = title;
  return session;
}

/**
 * Write a session to disk as compact JSON through a temp file plus rename.
 *
 * @param session Session to save.
 * @returns Path of the saved file.
 */
export function saveSession(session: Session): string {
  mkdirSync(sessionsDir(), { recursive: true });
  const file = sessionPath(session.id);
  const temp = `${file}.tmp-${process.pid}`;
  writeFileSync(temp, `${JSON.stringify(session)}\n`, "utf8");
  renameSync(temp, file);
  return file;
}

/**
 * Make a short unique session id from a timestamp with second and random parts.
 *
 * @returns An id like `pr-20261226-221033-a1b2`.
 */
export function newSessionId(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `pr-${stamp}-${randomBytes(2).toString("hex")}`;
}
