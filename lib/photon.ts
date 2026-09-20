export async function search(query: string) {
  try {
    const NYC_BBOX = "-74.2591,40.4774,-73.7002,40.9176";

    const response = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5&bbox=${NYC_BBOX}`,
    );

    if (!response.ok) {
      throw new Error(`Photon request failed: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (err) {
    throw new Error(`Photon search function error`);
  }
}
