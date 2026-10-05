const headers = { "Cache-Control": "no-store" };

// Keep the Google credential server-side and let the client fall back to a map
// on missing coverage, denied access, or a provider outage.
export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address")?.trim();
  if (!address || address.length > 250 || /[\x00-\x1f]/.test(address)) {
    return Response.json({ error: "A valid building address is required." }, { status: 400, headers });
  }
  const key = process.env.GOOGLE_STREET_VIEW_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return new Response(null, { status: 503, headers });

  try {
    const url = new URL("https://maps.googleapis.com/maps/api/streetview");
    url.search = new URLSearchParams({
      key, location: address, size: "640x480", fov: "80",
      source: "outdoor", radius: "50", return_error_code: "true",
    }).toString();
    const image = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    const contentType = image.headers.get("content-type") ?? "";
    if (!image.ok || !contentType.startsWith("image/")) {
      return new Response(null, { status: 502, headers });
    }
    return new Response(await image.arrayBuffer(), {
      headers: { ...headers, "Content-Type": contentType, "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response(null, { status: 502, headers });
  }
}
