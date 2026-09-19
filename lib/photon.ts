export async function search(query: string) {
  const response = await fetch(
    `https://photon.komoot.io/api/?q=${query}&limit=${3}`,
  );

  if (!response.ok) {
    throw new Error(`Photon request failed: ${response.status}`);
  }

  const data = await response.json();
  console.log(data.features);
  return data;
}
