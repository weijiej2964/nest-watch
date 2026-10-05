import { createHmac, timingSafeEqual } from "node:crypto";

type Component = { longText: string; shortText?: string; types: string[] };
type Place = {
  formattedAddress?: string;
  addressComponents?: Component[];
  photos?: { name: string; authorAttributions?: { displayName: string; uri?: string; photoUri?: string }[]; googleMapsUri?: string }[];
};

const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const normalize = (value: string) => value.toLowerCase().replace(/\b(\d+)(st|nd|rd|th)\b/g, "$1")
  .replace(/\b(street|avenue|road|boulevard|place|drive|east|west|north|south)\b/g,
    (word) => ({ street: "st", avenue: "ave", road: "rd", boulevard: "blvd", place: "pl", drive: "dr", east: "e", west: "w", north: "n", south: "s" })[word]!)
  .replace(/[^a-z0-9-]+/g, " ").trim();

function matchesAddress(place: Place, address: string) {
  const component = (type: string) => place.addressComponents?.find((item) => item.types.includes(type));
  const number = component("street_number")?.longText;
  const route = component("route")?.longText;
  if (!number || !route || component("administrative_area_level_1")?.shortText !== "NY") return false;
  if (normalize(address.split(",")[0]) !== normalize(`${number} ${route}`)) return false;
  const zip = address.match(/\b\d{5}(?:-\d{4})?\b(?=[^,]*$)/)?.[0]?.slice(0, 5);
  if (zip && component("postal_code")?.longText !== zip) return false;
  const borough = address.match(/\b(Manhattan|Bronx|Brooklyn|Queens|Staten Island)\b/i)?.[0];
  if (borough && !place.addressComponents?.some((item) => item.longText.toLowerCase().includes(borough.toLowerCase()))) return false;
  return true;
}

function sign(value: string, key: string) {
  return createHmac("sha256", key).update(value).digest("hex");
}

// Proxy photo bytes to keep the API key on the server. Only signed photo
// references from a building lookup can be used to request an image.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return fail("Building photos are not configured yet.", 503);
  const name = params.get("photo");
  try {
    if (name) {
      const expires = params.get("expires") ?? "";
      const signature = params.get("signature") ?? "";
      if (!/^places\/[\w-]+\/photos\/[\w-]+$/.test(name) || !/^\d{13}$/.test(expires) || Number(expires) < Date.now()
        || !/^[a-f0-9]{64}$/.test(signature) || !timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(sign(`${name}:${expires}`, key), "hex"))) {
        return fail("This photo link has expired or is invalid. Refresh the gallery.", 400);
      }
      const upstream = new URL(`https://places.googleapis.com/v1/${name}/media`);
      upstream.search = new URLSearchParams({ key, maxWidthPx: "1600", skipHttpRedirect: "true" }).toString();
      const media = await fetch(upstream, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!media.ok) return fail("This photo is unavailable. Refresh the gallery to try again.", 502);
      const { photoUri } = await media.json();
      const imageUrl = new URL(photoUri);
      if (imageUrl.protocol !== "https:" || !imageUrl.hostname.endsWith(".googleusercontent.com")) return fail("The photo provider returned an invalid image.", 502);
      const image = await fetch(imageUrl, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      const contentType = image.headers.get("content-type") ?? "";
      if (!image.ok || !contentType.startsWith("image/")) return fail("This photo could not be loaded.", 502);
      return new Response(await image.arrayBuffer(), { headers: { ...headers, "Content-Type": contentType, "X-Content-Type-Options": "nosniff" } });
    }

    const address = params.get("address")?.trim();
    if (!address || address.length > 250 || /[\x00-\x1f]/.test(address)) return fail("A valid building address is required.", 400);
    const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.formattedAddress,places.addressComponents,places.photos" },
      body: JSON.stringify({ textQuery: address, pageSize: 3, languageCode: "en", regionCode: "US" }),
    });
    if (!response.ok) return fail(response.status === 403
      ? "Google denied photo access. Check Places API (New), billing, and key restrictions."
      : "Building photos are temporarily unavailable. Please try again later.", 503);
    const data: { places?: Place[] } = await response.json();
    const place = data.places?.find((candidate) => matchesAddress(candidate, address));
    const expires = String(Date.now() + 60 * 60 * 1000);
    const photos = (place?.photos ?? []).slice(0, 10).map((photo, index) => {
      const query = new URLSearchParams({ photo: photo.name, expires, signature: sign(`${photo.name}:${expires}`, key) });
      return {
        src: `/api/building-photos?${query}`, alt: `Photo ${index + 1} of the place at ${address}`,
        caption: place?.formattedAddress ?? address, source: "places",
        authors: photo.authorAttributions ?? [], googleMapsUri: photo.googleMapsUri,
      };
    });
    return Response.json({ photos }, { headers });
  } catch {
    // Provider errors may contain credentials; never forward or log them.
    return fail("Building photos could not be reached. Please try again.", 502);
  }
}
