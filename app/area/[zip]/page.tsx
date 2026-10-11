"use client";

import type { AreaStatsDetailsProps } from "@/types/types";
import { useEffect, useState } from "react";

export default function AreaStatsDetailsPage({
  params,
}: {
  params: AreaStatsDetailsProps;
}) {
  const [zip, setZip] = useState<string | null>(null);

  useEffect(() => {
    async function getZip() {
      const resolvedParams = await params;
      setZip(resolvedParams.zip);
    }

    getZip();
  }, [params]);

  return (
    <main>
      <p className="m-20">{zip}</p>
    </main>
  );
}
