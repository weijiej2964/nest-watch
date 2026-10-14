import type { Dataset } from "@/types/areaTypes";

export function getLast12MonthLabels(): string[] {
  const now = new Date();

  return Array.from({ length: 12 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);

    return date.toLocaleString("en-US", {
      month: "short",
    });
  });
}

export function getBoroughFromZip(zip: string): string {
  const zipNum: number = Number(zip);
  if (zipNum >= 10001 && zipNum <= 10282) {
    return "Manhattan";
  }
  if (zipNum >= 10301 && zipNum <= 10314) {
    return "Staten Island";
  }
  if (zipNum >= 10451 && zipNum <= 10475) {
    return "Bronx";
  }
  if (zipNum >= 11201 && zipNum <= 11256) {
    return "Brooklyn";
  }

  return "Queens";
}

export function getTodayDate(): Date {
  const today = new Date();
  return today;
}

export function getOneYearAgo(): Date {
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  oneYearAgo.setMonth(oneYearAgo.getMonth() + 1);
  oneYearAgo.setDate(1);
  oneYearAgo.setHours(0, 0, 0, 0);
  return oneYearAgo;
}

async function getHPDMonths(zip: string) {
  const url = new URL("https://data.cityofnewyork.us/resource/wvxf-dwi5.json");

  url.searchParams.set(
    "$select",
    [
      "date_trunc_ym(inspectiondate) as month",
      "count(*) as total",
      "count(case when violationstatus = 'Open' then 1 end) as open",
      "count(case when class = 'A' then 1 end) as class_a",
      "count(case when class = 'B' then 1 end) as class_b",
      "count(case when class = 'C' then 1 end) as class_c",
    ].join(","),
  );

  url.searchParams.set(
    "$where",
    [
      `zip = '${zip}'`,
      `inspectiondate >= '${getOneYearAgo().toISOString().slice(0, -1)}'`,
      `inspectiondate <= '${getTodayDate().toISOString().slice(0, -1)}'`,
    ].join(" AND "),
  );

  url.searchParams.set("$group", "month");
  url.searchParams.set("$order", "month ASC");

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`HPD request failed: ${response.status}`);
  }

  const rows = await response.json();
  return rows;
}

async function getHPDRecents(zip: string) {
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

export async function getHPDData(zip: string): Promise<Dataset> {
  //monthly data
  const rows = await getHPDMonths(zip);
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
  const data = await getHPDRecents(zip);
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
