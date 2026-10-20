import type { Dataset } from "@/types/areaTypes";
import { getOneYearAgo, getTodayDate } from "@/lib/areaStatsHelper";

const URL_311 = "https://data.cityofnewyork.us/resource/erm2-nwe9.json";

function assertZip(zip: string) {
  if (!/^\d{5}$/.test(zip)) {
    throw new Error(`Invalid zip: ${zip}`);
  }
}

function whereLastYear(zip: string) {
  return [
    `incident_zip='${zip}'`,
    `created_date >= '${getOneYearAgo().toISOString().slice(0, -1)}'`,
    `created_date <= '${getTodayDate().toISOString().slice(0, -1)}'`,
  ].join(" AND ");
}

async function fetch311(url: URL) {
  const response = await fetch(url, {
    headers: { "User-Agent": "nest-watch/1.0", Accept: "application/json" },
  });

  if (!response.ok) {
    const body = await response.text();
    console.error("311 error body:", body);
    console.error("URL used:", response.url);
    throw new Error(`311 request failed: ${response.status}`);
  }

  return response.json();
}

async function get311ByMonths(zip: string) {
  assertZip(zip);
  const url = new URL(URL_311);

  url.searchParams.set(
    "$select",
    [
      "date_trunc_ym(created_date) as month",
      "count(*) as total",
      "sum(case(status='Closed' OR status='Canceled',0,true,1)) as open",
    ].join(","),
  );
  url.searchParams.set("$where", whereLastYear(zip));
  url.searchParams.set("$group", "month");
  url.searchParams.set("$order", "month ASC");

  const rows = await fetch311(url);

  return rows.map((row: any) => ({
    month: row.month,
    total: Number(row.total),
    open: Number(row.open),
  }));
}

async function get311ByType(zip: string) {
  assertZip(zip);
  const url = new URL(URL_311);

  url.searchParams.set("$select", "complaint_type,count(*) as total");
  url.searchParams.set("$where", whereLastYear(zip));
  url.searchParams.set("$group", "complaint_type");
  url.searchParams.set("$order", "total DESC");
  url.searchParams.set("$limit", "5");

  const rows = await fetch311(url);

  return rows.map((row: any) => ({
    label: row.complaint_type,
    value: Number(row.total),
  }));
}

async function get311ByRecents(zip: string) {
  assertZip(zip);
  const url = new URL(URL_311);

  url.searchParams.set(
    "$select",
    "unique_key,created_date,complaint_type,descriptor,incident_address,cross_street_1,cross_street_2,status",
  );
  url.searchParams.set("$where", `incident_zip='${zip}'`);
  url.searchParams.set("$order", "created_date DESC");
  url.searchParams.set("$limit", "10");

  return fetch311(url);
}

export async function get311ZipData(zip: string): Promise<Dataset> {
  const [months, breakdown, data] = await Promise.all([
    get311ByMonths(zip),
    get311ByType(zip),
    get311ByRecents(zip),
  ]);

  const total = months.reduce((sum: number, row: any) => sum + row.total, 0);
  const open = months.reduce((sum: number, row: any) => sum + row.open, 0);
  const monthly = months.map((row: any) => row.total);

  const recent = data.map((row: any) => ({
    id: row.unique_key,
    date: row.created_date,
    title: row.complaint_type,
    address:
      row.incident_address ??
      [row.cross_street_1, row.cross_street_2].filter(Boolean).join(" & "),
    open: row.status !== "Closed" && row.status !== "Canceled",
  }));

  return { total, open, breakdown, monthly, recent };
}
