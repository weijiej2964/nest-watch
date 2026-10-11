export async function verifyZip(query: string): Promise<Boolean> {
  try {
    const response = await fetch(
      `https://data.cityofnewyork.us/api/v3/views/35j5-n34v/query.json?query=SELECT%0A%20%20%60zcta5%60%2C%0A%20%20%60arealand%60%2C%0A%20%20%60areawater%60%2C%0A%20%20%60centlat%60%2C%0A%20%20%60centlon%60%2C%0A%20%20%60intptlat%60%2C%0A%20%20%60intptlon%60%2C%0A%20%20%60the_geom%60%0AWHERE%20caseless_one_of(%60zcta5%60%2C%20%22${query}%22)`,
    );

    if (!response.ok) {
      throw new Error(`NYC Open Data request failed: ${response.status}`);
    }

    const data = await response.json();
    if (data.length) {
      return true;
    } else {
      return false;
    }
  } catch (err) {
    throw new Error(`Verify zip failed`);
  }
}
