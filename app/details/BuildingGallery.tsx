"use client";

import Image from "next/image";
import { Camera, ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import type { BuildingPhoto } from "@/lib/building-photos";

export default function BuildingGallery({ photos, isSample, onRetry, onPhotoError }: { photos: BuildingPhoto[]; isSample: boolean; onRetry?: () => void; onPhotoError?: (src: string) => void }) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const photo = photos[index];

  function markFailed(src: string) {
    dialog.current?.close();
    setFailed((previous) => previous.includes(src) ? previous : [...previous, src]);
    onPhotoError?.(src);
  }

  function move(direction: number) {
    setIndex((current) => (current + direction + photos.length) % photos.length);
  }

  function handleKeys(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    }
  }

  function handleSwipe(event: TouchEvent<HTMLElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
  }

  if (!photo) return <section className="building-gallery gallery-empty"><Camera aria-hidden="true" /><p>No building photos available yet.</p></section>;

  function renderImage(expanded = false) {
    return failed.includes(photo.src) ? (
      <div className="gallery-empty"><Camera size={32} aria-hidden="true" /><p>This photo could not be loaded.</p><span>Try another photo using the arrows.</span></div>
    ) : (
      <Image key={photo.src} src={photo.src} alt={photo.alt} fill unoptimized sizes={expanded ? "100vw" : "(max-width: 800px) 100vw, 60vw"} className={`gallery-image ${expanded || photo.source === "streetview" ? "gallery-image-expanded" : ""} `} loading="eager" onError={() => markFailed(photo.src)} />
    );
  }

  function renderControls() {
    return photos.length > 1 && <>
      <button type="button" className="gallery-arrow gallery-prev" aria-label="Previous photo" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></button>
      <button type="button" className="gallery-arrow gallery-next" aria-label="Next photo" onClick={() => move(1)}><ChevronRight aria-hidden="true" /></button>
    </>;
  }

  const swipeProps = {
    onTouchStart: (event: TouchEvent<HTMLElement>) => { touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; },
    onTouchEnd: handleSwipe,
    onTouchCancel: () => { touchStart.current = null; },
  };

  function renderAttribution() {
    if (photo.source !== "places") return null;
    const safeUrl = (url?: string) => url?.startsWith("https://") ? url : undefined;
    return <div className="gallery-attribution">
      <span className="google-maps-attribution" translate="no">Google Maps</span>
      {photo.authors?.map((author, authorIndex) => <span className="gallery-author" key={`${author.displayName}:${authorIndex}`}>
        {safeUrl(author.photoUri) && <Image src={author.photoUri!} alt="" width={24} height={24} unoptimized />}
        {safeUrl(author.uri) ? <a href={author.uri} target="_blank" rel="noopener noreferrer">{author.displayName}</a> : author.displayName}
      </span>)}
      {safeUrl(photo.googleMapsUri) && <a href={photo.googleMapsUri} target="_blank" rel="noopener noreferrer">View source photo</a>}
    </div>;
  }

  return (
    <section className="building-gallery" aria-label={isSample ? "Sample building photos" : "Building photos"} aria-roledescription="carousel" onKeyDown={handleKeys}>
      <div className="gallery-main" {...swipeProps}>
        <button type="button" className="gallery-open" aria-label="Open expanded photo gallery" onClick={() => dialog.current?.showModal()}>{renderImage()}</button>
        <span className="gallery-badge"><Camera size={14} aria-hidden="true" />{photo.source === "streetview" ? "Google Street View" : photo.source === "places" ? "Place photos" : isSample ? "Sample photos" : "Building photos"}</span>
        {renderControls()}
        <span className="gallery-counter">{index + 1} / {photos.length}</span>
        <button type="button" className="gallery-expand" onClick={() => dialog.current?.showModal()}><Expand size={16} aria-hidden="true" /> View photos</button>
      </div>
      <div className="gallery-thumbnails" aria-label="Choose a photo">
        {photos.map((item, photoIndex) => (
          <button type="button" key={item.src} className="gallery-thumbnail" aria-label={`Show photo ${photoIndex + 1}: ${item.caption}`} aria-pressed={index === photoIndex} onClick={() => setIndex(photoIndex)}>
            {failed.includes(item.src) ? <Camera aria-hidden="true" /> : <Image src={item.src} alt="" fill unoptimized sizes="100px" className="gallery-image" onError={() => markFailed(item.src)} />}
          </button>
        ))}
      </div>
      <p className="gallery-caption" aria-live="polite">{photo.caption} · {index + 1} of {photos.length}</p>
      {isSample && <p className="gallery-disclaimer">Illustrative photos from Unsplash. These are not photos of this property.</p>}
      {renderAttribution()}
      {failed.length > 0 && onRetry && <button type="button" className="gallery-retry" onClick={onRetry}>Reload photos</button>}
      <dialog ref={dialog} className="gallery-dialog" aria-label="Expanded photo gallery" onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="gallery-dialog-heading"><span>{isSample ? "Sample photos · " : ""}{index + 1} / {photos.length}</span><button type="button" className="gallery-close" aria-label="Close photo gallery" onClick={() => dialog.current?.close()} autoFocus><X aria-hidden="true" /></button></div>
        <div className="gallery-expanded-photo" {...swipeProps}>{renderImage(true)}{renderControls()}</div>
        {renderAttribution()}
        <p className="gallery-caption" aria-live="polite">{photo.caption}{isSample && " — illustrative photo, not this property"}</p>
      </dialog>
    </section>
  );
}
