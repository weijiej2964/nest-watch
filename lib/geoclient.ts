export async function getDataWithAddress(
  houseNumber: string,
  street: string,
  zip: string,
) {
  try {
    const response = await fetch(
      `https://api.nyc.gov/geoclient/v2/address?houseNumber=${houseNumber}&street=${encodeURIComponent(street)}&zip=${zip}`,
      {
        headers: {
          "Ocp-Apim-Subscription-Key": `0e25bd817bc240afa68efd85f54da4a8`,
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
