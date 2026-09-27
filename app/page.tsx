"use client";

import { useRouter } from "next/navigation";
import Search from "@/components/Search";
import { Navbar } from "@/components/navbar";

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
    router.push(`/details?bin=${bin}`);
  }

  return (
    <main>
      <Navbar />
      <div className="pt-28">
        <Search onSelect={OnSelectAddress} />
        </div>
    </main>
      
  );
}
