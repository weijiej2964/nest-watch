export async function getDataWithAddress(
  houseNumber: string,
  street: string,
  zip: string,
) {
  try {
    if (!process.env.GEOCLIENT_V2_PRIMARY_KEY) {
      throw new Error(`Geoclient api key missing`);
    }

    const params = new URLSearchParams({ houseNumber, street, zip });
    const response = await fetch(
      `https://api.nyc.gov/geoclient/v2/address?${params.toString()}`,
      {
        headers: {
          "Ocp-Apim-Subscription-Key": process.env.GEOCLIENT_V2_PRIMARY_KEY,
        },
      },
    );

    if (!response.ok) {
      const responseBody = await response.text();
      throw new Error(
        `Geoclient v2 request failed (${response.status}): ${responseBody.slice(0, 200)}`,
      );
    }

    const data = await response.json();
    return data;
  } catch (err) {
    if (err instanceof Error) throw err;
    throw new Error("Geoclient v2 request failed.");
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
