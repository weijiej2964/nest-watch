export type BuildingPhoto = {
  src: string;
  alt: string;
  caption: string;
  source?: "places" | "streetview";
  authors?: { displayName: string; uri?: string; photoUri?: string }[];
  googleMapsUri?: string;
};

// Add verified photos by BIN here. Local files can live in public/buildings/<bin>/.
// Example: "1234567": [{ src: "/buildings/1234567/front.jpg", alt: "Building entrance", caption: "Entrance" }]
const photosByBin: Record<string, BuildingPhoto[]> = {};

export function getBuildingPhotos(bin: string) {
  const photos = photosByBin[bin];
  return { photos: photos ?? [], isSample: false };
}
