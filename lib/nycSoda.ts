const BASE = "https://data.cityofnewyork.us/resource";

type Rows = Record<string, string>[];

const MAX_ATTEMPTS = 4;
const ATTEMPT_TIMEOUT_MS = 30_000;
const TOTAL_BUDGET_MS = 70_000; // stop retrying once a request has taken this long overall
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Last good answer per URL, kept in memory. If NYC Open Data is down, an older answer beats an error.
const lastGood = new Map<string, Rows>();
const LAST_GOOD_LIMIT = 300;
// Identical requests already on their way share one upstream call.
const inFlight = new Map<string, Promise<Rows>>();

function remember(key: string, rows: Rows) {
  lastGood.delete(key);
  lastGood.set(key, rows);
  if (lastGood.size > LAST_GOOD_LIMIT) lastGood.delete(lastGood.keys().next().value!);
}

async function fetchWithRetry(url: URL, dataset: string, revalidate: number): Promise<Rows> {
  const started = Date.now();
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, {
        ...(revalidate > 0 ? { next: { revalidate } } : { cache: "no-store" as const }),
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
      if (response.ok) return (await response.json()) as Rows;
      lastError = new Error(`${dataset} request failed: ${response.status}`);
      // 4xx other than 429 means the query itself is wrong: retrying won't help.
      if (response.status < 500 && response.status !== 429) break;
    } catch (error) {
      lastError = error;
    }
    const delay = 500 * 2 ** (attempt - 1) + Math.random() * 300;
    if (attempt === MAX_ATTEMPTS || Date.now() - started + delay > TOTAL_BUDGET_MS) break;
    await wait(delay);
  }
  throw lastError;
}

/**
 * Fetches a NYC Open Data table as JSON. In: dataset id, SoQL params, optional cache seconds (0 = no cache).
 * Out: rows. NYC Open Data often answers 503/429 for a moment under load, so those and network errors are
 * retried with backoff; if every try fails, the last good answer for the same query is returned instead.
 */
export async function soda(
  dataset: string,
  params: Record<string, string>,
  options: { revalidate?: number } = {},
): Promise<Rows> {
  const url = new URL(`${BASE}/${dataset}.json`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const key = url.toString();

  let request = inFlight.get(key);
  if (!request) {
    request = fetchWithRetry(url, dataset, options.revalidate ?? 86400)
      .then((rows) => {
        remember(key, rows);
        return rows;
      })
      .catch((error) => {
        const stale = lastGood.get(key);
        if (stale) {
          console.warn(`${dataset}: NYC Open Data failed, serving the last good answer.`, error);
          return stale;
        }
        throw error;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, request);
  }
  return request;
}

/** First day of the month N months back, as "YYYY-MM-01T00:00:00". In: 0 = this month, 12 = a year ago. */
export function monthStart(monthsAgo: number): string {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() - monthsAgo);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01T00:00:00`;
}

/** "425 EAST 25TH STREET" -> "425 East 25th Street" */
export const titleCase = (text: string) =>
  text.toLowerCase().replace(/(^|[\s/-])([a-z])/g, (_, separator, letter) => separator + letter.toUpperCase());