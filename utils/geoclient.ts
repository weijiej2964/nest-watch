import { NYCPropertyLocation } from "@/types/types";

export async function geocodeWithAddress(
  houseNumber: string,
  street: string,
  zip: string,
): Promise<NYCPropertyLocation> {
  const params = new URLSearchParams({
    houseNumber,
    street,
  });

  const response = await fetch(
    `https://api.nyc.gov/geoclient/v2/address?houseNumber=${houseNumber}&street=${street}&zip=${zip}`,
    {
      headers: {
        "Ocp-Apim-Subscription-Key": process.env.GEOCLIENT_V2_PRIMARY_KEY!,
      },
    },
  );

  if (!response.ok) {
    const error = await response.text();

    throw new Error(`NYC Geoclient API error ${response.status}: ${error}`);
  }

  const data = await response.json();

  console.log(data);

  return data;
}
