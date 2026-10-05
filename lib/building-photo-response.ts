import type { BuildingPhoto } from "./building-photos";

export async function readBuildingPhotos(response: Response): Promise<BuildingPhoto[]> {
  const unavailable = `Building photos are temporarily unavailable (HTTP ${response.status}). Please try again.`;
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error(unavailable);
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The photo service returned an invalid response. Please try again.");
  }
  if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : unavailable);
  if (!Array.isArray(data?.photos) || !data.photos.every((photo: BuildingPhoto | null) =>
    photo && typeof photo.src === "string" && typeof photo.alt === "string" && typeof photo.caption === "string")) {
    throw new Error("The photo service returned an invalid response. Please try again.");
  }
  return data.photos;
}
