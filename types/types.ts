export type NYCPropertyLocation = {
  bin: string | null;
  bbl: string | null;

  borough: string | null;
  boroughCode: string | null;

  block: string | null;
  lot: string | null;

  houseNumber: string | null;
  street: string | null;
  zipCode: string | null;

  latitude: number | null;
  longitude: number | null;

  raw: unknown;
};

export type AreaStatsDetailsProps = {
  zip: string;
};
