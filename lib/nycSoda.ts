const BASE = "https://data.cityofnewyork.us/resource";

/** Fetches a NYC Open Data table as JSON. In: dataset id, SoQL params. Out: rows (cached for a day by Next.js). */
export async function soda(dataset: string, params: Record<string, string>): Promise<Record<string, string>[]> {
  const url = new URL(`${BASE}/${dataset}.json`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

  const response = await fetch(url, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`${dataset} request failed: ${response.status}`);
  return response.json();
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