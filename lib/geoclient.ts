export async function getDataWithAddress(
  houseNumber: string,
  street: string,
  zip: string,
) {
  try {
    if (!process.env.GEOCLIENT_V2_PRIMARY_KEY) {
      throw new Error(`Geoclient api key missing`);
    }

    const response = await fetch(
      `https://api.nyc.gov/geoclient/v2/address?houseNumber=${houseNumber}&street=${encodeURIComponent(street)}&zip=${zip}`,
      {
        headers: {
          "Ocp-Apim-Subscription-Key": process.env.GEOCLIENT_V2_PRIMARY_KEY,
        },
      },
    );

    if (!response.ok) {
      throw new Error(`geoclient v2 request failed: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (err) {
    throw new Error("geoclient v2 fetching gone wrong");
  }
}

export async function getSearchSuggestions(address: string) {
  if (!process.env.GEOCLIENT_V2_PRIMARY_KEY) {
    throw new Error(`Geoclient api key missing`);
  }

  const url = new URL("https://api.nyc.gov/geoclient/v2/search");
  url.searchParams.set("input", address);
  url.searchParams.set("returnPossiblesWithExact", "true");

  const res = await fetch(url, {
    headers: {
      "Ocp-Apim-Subscription-Key": process.env.GEOCLIENT_V2_PRIMARY_KEY,
    },
  });
  if (!res.ok) {
    throw new Error(`Api request to nyc geoclient failed: ${res.status}`);
  }

  const data = await res.json();

  return data;
}
