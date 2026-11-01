import { notFound } from "next/navigation";
import AreaDashboard from "@/components/AreaDashboard";
import { getAreaStats } from "@/lib/areaStats";

export const revalidate = 3600;

export default async function ZipDetailPage({
  params,
}: {
  params: Promise<{ zip: string }>;
}) {
  const { zip } = await params;

  if (!/^\d{5}$/.test(zip)) {
    notFound();
  }

  const stats = await getAreaStats(zip);
  return <AreaDashboard stats={stats} />;
}
