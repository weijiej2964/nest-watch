"use client";

import { useRouter } from "next/navigation";
import Search from "@/components/Search";

export default function Home() {
  const router = useRouter();

  async function OnSelectAddress(
    houseNumber: string,
    street: string,
    zip: string,
  ) {
    const res = await fetch(
      `/api/geoclient?houseNumber=${houseNumber}&street=${street}&zip=${zip}`,
    );
    const { bbl, bin } = await res.json();
    router.push(`/details?bbl=${bbl}&bin=${bin}`);
  }

  return (
    <main>
      <Search onSelect={OnSelectAddress} />
    </main>
  );
}
