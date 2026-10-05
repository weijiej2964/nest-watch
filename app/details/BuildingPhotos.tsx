"use client";

import { useEffect, useState } from "react";
import { Camera } from "lucide-react";
import { getBuildingPhotos, type BuildingPhoto } from "@/lib/building-photos";
import BuildingGallery from "./BuildingGallery";
import { readBuildingPhotos } from "@/lib/building-photo-response";

export default function BuildingPhotos({ bin, address, resolving }: { bin: string; address: string; resolving: boolean }) {
  const [result, setResult] = useState<{ photos: BuildingPhoto[]; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const local = getBuildingPhotos(bin).photos;

  useEffect(() => {
    if (!address) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/building-photos?${new URLSearchParams({ address })}`, { signal: controller.signal });
        const photos = await readBuildingPhotos(response);
        if (!controller.signal.aborted) setResult({ photos });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ photos: [], error: error instanceof Error ? error.message : "Could not load building imagery." });
      }
    }
    void load();
    return () => controller.abort();
  }, [address, attempt]);

  const photos = [...local, ...(result?.photos ?? [])].filter((photo) => !failed.includes(photo.src));
  const loading = !result && (!!address || resolving);
  const retry = () => { setResult(null); setFailed([]); setAttempt((value) => value + 1); };
  const onPhotoError = (src: string) => setFailed((previous) => previous.includes(src) ? previous : [...previous, src]);
  if (photos.length) return <BuildingGallery key={`${attempt}:${photos.map((photo) => photo.src).join()}`} photos={photos} isSample={false} onRetry={retry} onPhotoError={onPhotoError} />;

  const streetSrc = `/api/building-streetview?${new URLSearchParams({ address, attempt: String(attempt) })}`;
  if (!loading && address && !failed.includes(streetSrc)) {
    return <BuildingGallery key={streetSrc} photos={[{
      src: streetSrc, alt: `Street View near ${address}`, source: "streetview",
      caption: `Street View near ${address}`,
    }]} isSample={false} onPhotoError={onPhotoError} />;
  }

  if (!loading) {
    const location = address || "New York City, NY";
    return <section className="building-gallery gallery-map" aria-label="Location map">
      <iframe title={address ? `Map of ${address}` : "New York City map"}
        src={`https://www.google.com/maps?${new URLSearchParams({ q: location, output: "embed", z: address ? "17" : "11" })}`}
        referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
      <p className="gallery-caption">{address ? "Location preview" : "New York City"}</p>
      <p className="gallery-disclaimer">{address ? location : "Search by address to see this building’s exact location."}</p>
      <a className="gallery-map-link" href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: location })}`} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
    </section>;
  }

  return <section className="building-gallery gallery-empty gallery-status" aria-live="polite" aria-busy={loading}>
    <Camera aria-hidden="true" />
    <p>Loading building imagery...</p>
  </section>;
}
