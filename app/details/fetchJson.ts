/**
 * Client-side JSON fetch that quietly retries once or twice before giving up, so a brief NYC Open Data
 * hiccup never reaches the reader. 4xx answers (bad input, nothing found) are not retried.
 */
export async function fetchJson<T>(url: string, { attempts = 3, signal }: { attempts?: number; signal?: AbortSignal } = {}): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { signal });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data as T;
      lastError = new Error(data?.error ?? `Request failed (${response.status}).`);
      if (response.status < 500) break;
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
    if (signal?.aborted) break;
  }
  throw lastError;
}
