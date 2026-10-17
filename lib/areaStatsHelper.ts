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
