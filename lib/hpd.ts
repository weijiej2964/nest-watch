import type { Dataset } from "@/types/areaTypes";
import { getOneYearAgo, getTodayDate } from "@/lib/areaStatsHelper";

async function getHPDByMonths(zip: string) {
  // Only allow a 5-digit zip, so nothing strange goes into the query
  if (!/^\d{5}$/.test(zip)) {
    throw new Error(`Invalid zip: ${zip}`);
  }

  const url = new URL("https://data.cityofnewyork.us/resource/wvxf-dwi5.json");

  url.searchParams.set(
    "$select",
    [
      "date_trunc_ym(inspectiondate) as month",
      "count(*) as total",
      "sum(case(violationstatus='Open',1,true,0)) as open",
      "sum(case(class='A',1,true,0)) as class_a",
      "sum(case(class='B',1,true,0)) as class_b",
      "sum(case(class='C',1,true,0)) as class_c",
    ].join(","),
  );

  url.searchParams.set(
    "$where",
    [
      `zip='${zip}'`,
      `inspectiondate >= '${getOneYearAgo().toISOString().slice(0, -1)}'`,
      `inspectiondate <= '${getTodayDate().toISOString().slice(0, -1)}'`,
    ].join(" AND "),
  );

  url.searchParams.set("$group", "month");
  url.searchParams.set("$order", "month ASC");

  const headers: Record<string, string> = {
    "User-Agent": "nest-watch/1.0",
    Accept: "application/json",
  };
  if (process.env.SOCRATA_APP_TOKEN) {
    headers["X-App-Token"] = process.env.SOCRATA_APP_TOKEN;
  }

  const response = await fetch(url, { headers });

  if (!response.ok) {
    const body = await response.text();
    console.error("HPD error body:", body);
    console.error("URL used:", response.url);
    throw new Error(`HPD request failed: ${response.status}`);
  }

  const rows = await response.json();

  // sum() and count() come back as strings, so turn them into numbers
  return rows.map((row: any) => ({
    month: row.month,
    total: Number(row.total),
    open: Number(row.open),
    class_a: Number(row.class_a),
    class_b: Number(row.class_b),
    class_c: Number(row.class_c),
  }));
}

async function getHPDByRecents(zip: string) {
  const newurl = new URL(
    "https://data.cityofnewyork.us/resource/wvxf-dwi5.json",
  );

  newurl.searchParams.set(
    "$select",
    "violationid,inspectiondate,novdescription,housenumber,streetname,violationstatus",
  );

  newurl.searchParams.set("$where", `zip = '${zip}'`);
  newurl.searchParams.set("$order", "inspectiondate DESC");
  newurl.searchParams.set("$limit", "10");
  const res = await fetch(newurl);

  if (!res.ok) {
    throw new Error(`HPD request failed: ${res.status}`);
  }

  const data = await res.json();
  return data;
}

export async function getHPDZipData(zip: string): Promise<Dataset> {
  //monthly data
  const rows = await getHPDByMonths(zip);
  const summary = rows.reduce(
    (
      acc: {
        total: number;
        open: number;
        class_a: number;
        class_b: number;
        class_c: number;
      },
      row: any,
    ) => ({
      total: acc.total + Number(row.total),
      open: acc.open + Number(row.open),
      class_a: acc.class_a + Number(row.class_a),
      class_b: acc.class_b + Number(row.class_b),
      class_c: acc.class_c + Number(row.class_c),
    }),
    { total: 0, open: 0, class_a: 0, class_b: 0, class_c: 0 },
  );
  const monthly = rows.map((row: any) => {
    return row.total;
  });

  //recents
  const data = await getHPDByRecents(zip);
  const recent = data.map((row: any) => {
    return {
      id: row.violationid,
      date: row.inspectiondate,
      title: row.novdescription,
      address: `${row.housenumber} ${row.streetname}`,
      open: row.violationstatus === "Open" ? true : false,
    };
  });

  return {
    total: summary.total,
    open: summary.open,
    breakdown: [
      { label: "Class A", value: summary.class_a },
      { label: "Class B", value: summary.class_b },
      { label: "Class C", value: summary.class_c },
    ],
    monthly,
    recent,
  };
}
