/**
 * @notice Tiny HTTP helper for the scholarly API clients. Adds a polite User-Agent, a timeout, retries with backoff on 429 and 5xx responses, releases response bodies before a retry, and validates JSON responses with a schema. Nothing here spends money; every caller in src/sources uses free endpoints only.
 * @author moayaan.eth
 */
import * as z from "zod/v4";

export const USER_AGENT = "paperraid/1.0.0 (https://github.com/moayaan1911/paperraid; mailto:moayaan.eth@gmail.com)";

export class HttpError extends Error {
  status: number;
  /** False when the server told us to wait longer than we are willing to sleep. */
  retryable: boolean;

  constructor(status: number, message: string, retryable = true) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.retryable = retryable;
  }
}

/** Longest Retry-After wait the helper will sleep, in milliseconds. */
export const MAX_RETRY_AFTER_MS = 30_000;

export interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryable(status: number): boolean {
  return status === 429 || status === 408 || (status >= 500 && status <= 599);
}

async function discardBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Body already consumed or cancelled, nothing to release
  }
}

async function request(url: string, options: FetchOptions): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const retries = options.retries ?? 2;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "*/*",
          ...(options.headers ?? {}),
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.ok) return response;

      if (!isRetryable(response.status) || attempt === retries) {
        await discardBody(response);
        throw new HttpError(response.status, `HTTP ${response.status} for ${url}`);
      }

      const retryAfter = Number(response.headers.get("retry-after"));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : 800 * 2 ** attempt;
      if (waitMs > MAX_RETRY_AFTER_MS) {
        await discardBody(response);
        throw new HttpError(
          response.status,
          `HTTP ${response.status} for ${url} (server asked to wait ${Math.round(waitMs / 1000)}s, above the ${MAX_RETRY_AFTER_MS / 1000}s cap)`,
          false,
        );
      }
      await discardBody(response);
      await sleep(waitMs);
    } catch (error) {
      lastError = error;
      if (error instanceof HttpError && (!isRetryable(error.status) || !error.retryable)) throw error;
      if (attempt === retries) break;
      await sleep(800 * 2 ** attempt);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Request failed for ${url}`);
}

/**
 * Fetch a URL and parse it as JSON.
 */
export async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<T> {
  const response = await request(url, {
    ...options,
    headers: { Accept: "application/json", ...(options.headers ?? {}) },
  });
  return (await response.json()) as T;
}

/**
 * Fetch a URL and return its body as text.
 */
export async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
  const response = await request(url, options);
  return await response.text();
}

/**
 * Fetch a URL, then validate the JSON body with a schema before anyone reads it. A response that does not match throws a short error instead of leaking unchecked fields into the rest of the code.
 *
 * @param url Endpoint to call.
 * @param schema Zod schema for the response body.
 * @param options Optional timeout, retry count and headers.
 * @returns The parsed response.
 */
export async function fetchJsonValidated<T>(url: string, schema: z.ZodType<T>, options: FetchOptions = {}): Promise<T> {
  const body = await fetchJson<unknown>(url, options);
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const where = issue ? `${issue.path.join(".") || "body"}: ${issue.message}` : "unknown shape";
  let host = "the source";
  try {
    host = new URL(url).hostname;
  } catch {
    // Keep the generic host name when the URL cannot be parsed
  }
  throw new Error(`unexpected response shape from ${host} (${where})`);
}
