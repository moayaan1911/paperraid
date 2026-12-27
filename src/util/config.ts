/**
 * @notice Reads the one local setting PaperRaid needs: the contact email that Unpaywall requires. It comes from the environment first, then a local .env file, and never from the repo.
 * @author moayaan.eth
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { paperraidHome } from "./cache.js";

/**
 * Options that can carry an explicit contact email.
 */
export interface ContactOptions {
  email?: string;
}

/**
 * Parse one KEY=value pair out of a .env style file.
 *
 * @param file Path of the file to read, ignored when it does not exist.
 * @param key Key to look up.
 * @returns The trimmed value, or null when the file or key is missing.
 */
function readEnvFile(file: string, key: string): string | null {
  if (!existsSync(file)) return null;
  try {
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length === 0 || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      if (trimmed.slice(0, eq).trim() !== key) continue;
      return trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Resolve the contact email used by the free scholarly APIs.
 *
 * Order: explicit argument, PAPERRAID_EMAIL in the environment, ./.env in the
 * working directory, then ~/.paperraid/.env.
 *
 * @param explicit Optional email passed in by the caller.
 * @returns The email address, or null when nothing is configured.
 */
export function contactEmail(explicit?: string): string | null {
  const direct = explicit?.trim();
  if (direct) return direct;
  const fromEnv = process.env.PAPERRAID_EMAIL?.trim();
  if (fromEnv) return fromEnv;
  const cwdFile = readEnvFile(path.join(process.cwd(), ".env"), "PAPERRAID_EMAIL");
  if (cwdFile) return cwdFile;
  return readEnvFile(path.join(paperraidHome(), ".env"), "PAPERRAID_EMAIL");
}
