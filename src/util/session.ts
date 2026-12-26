/**
 * @notice Session store for PaperRaid: one JSON file per session under ~/.paperraid/sessions/<id>.json.
 * @author moayaan.eth
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createSession, type Session } from "../types/session.js";
import { paperraidHome } from "./cache.js";

/**
 * Directory that holds session JSON files.
 */
export function sessionsDir(): string {
  return path.join(paperraidHome(), "sessions");
}

/**
 * File path for one session id.
 *
 * @param id Session id.
 * @returns Absolute path to the session JSON file.
 */
export function sessionPath(id: string): string {
  return path.join(sessionsDir(), `${id}.json`);
}

/**
 * Load a session from disk, or create an empty one when it does not exist.
 *
 * @param id Session id.
 * @param title Optional title used when the session is created.
 * @returns The session object.
 */
export function loadOrCreateSession(id: string, title = ""): Session {
  const file = sessionPath(id);
  if (existsSync(file)) {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<Session>;
    return { ...createSession(id, title), ...parsed } as Session;
  }
  return createSession(id, title);
}

/**
 * Write a session to disk.
 *
 * @param session Session to save.
 * @returns Path of the saved file.
 */
export function saveSession(session: Session): string {
  mkdirSync(sessionsDir(), { recursive: true });
  const file = sessionPath(session.id);
  writeFileSync(file, JSON.stringify(session, null, 2) + "\n", "utf8");
  return file;
}

/**
 * Make a short session id from a timestamp.
 *
 * @returns An id like `pr-20261226-2210`.
 */
export function newSessionId(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `pr-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}
