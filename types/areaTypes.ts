export type Slice = { label: string; value: number };

export type RecordRow = {
  id: string;
  date: string; // already formatted, e.g. "Oct 3, 2026"
  title: string;
  address: string;
  open: boolean;
};

export type Dataset = {
  total: number;
  open: number;
  breakdown: Slice[]; // HPD: by class, DOB: by category, 311: by type
  monthly: number[]; // last 12 months, oldest first
  recent: RecordRow[];
};

export type AreaStats = {
  zip: string;
  borough: string;
  months: string[]; // 12 labels matching `monthly`
  hpd: Dataset;
  dob: Dataset;
  complaints311: Dataset;
};
