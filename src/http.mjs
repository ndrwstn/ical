// Fetch helpers with timeouts and bounded retries.
//
// The feeds depend on public endpoints (ufc.com, api.squiggle.com.au, cricket
// boards, Nominatim). Those occasionally answer 403/429/5xx or stall; retrying
// a couple of times with exponential backoff turns most of those into a
// successful run, and a hard timeout keeps a stuck socket from burning the
// whole CI job.

const DEFAULT_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_BASE_DELAY_MS = 1_000;

const RETRYABLE_STATUSES = new Set([403, 408, 425, 429]);

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function retryable(status) {
  return RETRYABLE_STATUSES.has(status) || status >= 500;
}

function retryDelay(response, attempt, baseDelayMs) {
  const retryAfter = Number(response?.headers?.get?.("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1_000;
  return baseDelayMs * 2 ** (attempt - 1);
}

/**
 * Performs a fetch, retrying transient failures.
 *
 * @param {string} url
 * @param {object} [options]
 * @param {number} [options.attempts]      Total attempts, including the first.
 * @param {number} [options.timeout]       Per-attempt timeout in milliseconds.
 * @param {number} [options.baseDelayMs]   First backoff delay; doubles each retry.
 * @returns {Promise<Response>} A response with `ok === true`.
 */
export async function request(url, options = {}) {
  const {
    attempts = DEFAULT_ATTEMPTS,
    timeout = DEFAULT_TIMEOUT_MS,
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
    ...init
  } = options;

  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let response;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await sleep(retryDelay(null, attempt, baseDelayMs));
      continue;
    }

    if (response.ok) return response;

    lastError = new Error(`${url} returned ${response.status}`);
    if (!retryable(response.status) || attempt === attempts) break;
    await response.body?.cancel?.();
    await sleep(retryDelay(response, attempt, baseDelayMs));
  }
  throw lastError;
}

export async function fetchText(url, options) {
  const response = await request(url, options);
  return response.text();
}

export async function fetchJson(url, options) {
  const response = await request(url, options);
  return response.json();
}
