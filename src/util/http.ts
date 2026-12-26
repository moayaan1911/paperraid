/**
 * @notice Tiny HTTP helper for the scholarly API clients. Adds a polite User-Agent, a timeout, and retries with backoff on 429 and 5xx responses. Nothing here spends money; every caller in src/sources uses free endpoints only.
 * @author moayaan.eth
 */

export const USER_AGENT = "paperraid/1.0.0 (https://github.com/moayaan1911/paperraid; mailto:moayaan.eth@gmail.com)";

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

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
        throw new HttpError(response.status, `HTTP ${response.status} for ${url}`);
      }

      const retryAfter = Number(response.headers.get("retry-after"));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : 800 * 2 ** attempt;
      await sleep(waitMs);
    } catch (error) {
      lastError = error;
      if (error instanceof HttpError && !isRetryable(error.status)) throw error;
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
