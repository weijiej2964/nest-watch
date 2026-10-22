export async function verifyZip(query: string): Promise<boolean> {
  // Only allow exactly 5 digits. This also keeps junk out of the query.
  if (!/^\d{5}$/.test(query)) return false;

  const url = new URL("https://data.cityofnewyork.us/resource/35j5-n34v.json");
  url.searchParams.set("$select", "zcta5");
  url.searchParams.set("$where", `zcta5='${query}'`);
  url.searchParams.set("$limit", "1");

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`NYC Open Data request failed: ${response.status}`);
  }

  const data = await response.json();
  return Array.isArray(data) && data.length > 0;
}
