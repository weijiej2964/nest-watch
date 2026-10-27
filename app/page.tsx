"use client";

import { useRouter } from "next/navigation";
import Search from "@/components/Search";
import { Navbar } from "@/components/navbar";
import CityBackdrop from "@/components/CityBackdrop";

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
    const details = new URLSearchParams({
      bin,
      address: `${houseNumber} ${street}, New York, NY ${zip}`,
    });
    router.push(`/details?${details}`);
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#060608]">
      <CityBackdrop />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-2xl flex-col items-center justify-center px-6 py-20 text-center mt-10">
        <p className="text-xs font-medium tracking-wide text-white/50">
          NYC property-violation lookup
        </p>

        <h1 className="mt-5 text-5xl font-light leading-[1.1] text-white sm:text-6xl">
          Every building
          <br />
          keeps <span className="italic text-white/60">a record.</span>
        </h1>

        <p className="mt-6 max-w-md text-[15px] leading-relaxed text-white/50">
          Search open HPD, DOB, and ECB violations for any address across the
          five boroughs — then bookmark it to compare against others.
        </p>

        <div className="mt-10 w-full max-w-md">
          <Search onSelect={OnSelectAddress} />
        </div>

        <div className="mt-14 flex items-center gap-8 text-xs text-white/35">
          <span className="flex flex-col items-center gap-1">
            <span className="text-sm font-medium text-white/70">5</span>
            boroughs
          </span>
          <span className="h-8 w-px bg-white/10" />
          <span className="flex flex-col items-center gap-1">
            <span className="text-sm font-medium text-white/70">
              HPD · DOB · ECB
            </span>
            data sources
          </span>
          <span className="h-8 w-px bg-white/10" />
          <span className="flex flex-col items-center gap-1">
            <span className="text-sm font-medium text-white/70">Free</span>
            to search
          </span>
        </div>
      </div>
    </main>
  );
}
