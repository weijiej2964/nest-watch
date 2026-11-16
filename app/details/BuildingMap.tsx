import { ExternalLink, MapPinned } from "lucide-react";

export default function BuildingMap({ address }: { address: string }) {
  const location = address.trim();
  if (!location) return null;

  const mapParams = new URLSearchParams({ q: location, output: "embed", z: "17" });
  const mapsUrl = `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: location })}`;

  return (
    <section className="building-map" aria-labelledby="building-map-title">
      <div className="building-map-heading">
        <div>
          <p className="eyebrow">Location</p>
          <h2 id="building-map-title">Building location</h2>
          <p>{location}</p>
        </div>
        <MapPinned size={22} aria-hidden="true" />
      </div>
      <iframe
        title={`Map showing ${location}`}
        src={`https://www.google.com/maps?${mapParams}`}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
      <a className="building-map-link" href={mapsUrl} target="_blank" rel="noopener noreferrer">
        Open in Google Maps
        <ExternalLink size={14} aria-hidden="true" />
      </a>
    </section>
  );
}
