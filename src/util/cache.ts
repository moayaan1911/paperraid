/**
 * @notice File cache for slow and rate limited sources. Entries live under ~/.paperraid/cache/ (or PAPERRAID_HOME when set) and are plain text, keyed by a hash of the request parts.
 * @author moayaan.eth
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * Root directory for everything PaperRaid writes on the machine.
 */
export function paperraidHome(): string {
  return process.env.PAPERRAID_HOME ?? path.join(os.homedir(), ".paperraid");
}

/**
 * Directory that holds cached HTTP responses.
 */
export function cacheDir(): string {
  return path.join(paperraidHome(), "cache");
}

/**
 * Stable cache key for a set of request parts.
 */
export function cacheKey(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 40);
}

/**
 * Read a cached value when it is still fresh.
 *
 * @param key Cache key from cacheKey.
 * @param maxAgeMs Maximum age in milliseconds.
 * @returns The cached text, or null when missing or expired.
 */
export async function cacheGet(key: string, maxAgeMs: number): Promise<string | null> {
  const file = path.join(cacheDir(), `${key}.txt`);
  try {
    const info = await stat(file);
    if (Date.now() - info.mtimeMs > maxAgeMs) return null;
    return await readFile(file, "utf8");
  } catch {
    return null;
  }
}

/**
 * Write a value into the cache.
 *
 * @param key Cache key from cacheKey.
 * @param value Text to store.
 */
export async function cacheSet(key: string, value: string): Promise<void> {
  await mkdir(cacheDir(), { recursive: true });
  await writeFile(path.join(cacheDir(), `${key}.txt`), value, "utf8");
}
