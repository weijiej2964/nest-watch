require('@next/env').loadEnvConfig(process.cwd());
(async () => {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  console.log('Google Maps key configured:', Boolean(key));
  if (!key) return;
  try {
    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.formattedAddress,places.photos' },
      body: JSON.stringify({ textQuery: '350 5th Avenue, Manhattan, NY', pageSize: 1 }), signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    console.log(JSON.stringify({ status: response.status, code: data.error?.status, reasons: data.error?.details?.map(x => x.reason).filter(Boolean), address: data.places?.[0]?.formattedAddress, photos: data.places?.[0]?.photos?.length ?? 0 }));
  } catch { console.log('Network request failed'); process.exitCode = 1; }
})();
