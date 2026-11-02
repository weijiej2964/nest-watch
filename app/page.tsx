"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Search from "@/components/Search";
import { Navbar } from "@/components/navbar";
import CityBackdrop from "@/components/CityBackdrop";

export default function Home() {
  const router = useRouter();
  const [lookupError, setLookupError] = useState("");
  const [lookingUp, setLookingUp] = useState(false);

  async function OnSelectAddress(
    houseNumber: string,
    street: string,
    zip: string,
  ): Promise<{ bin: string } | null> {
    setLookingUp(true);
    setLookupError("");

    try {
      const params = new URLSearchParams({ houseNumber, street, zip });
      const res = await fetch(`/api/geoclient?${params.toString()}`);
      const data = await res.json();

      if (!res.ok || typeof data.bin !== "string" || !/^\d{7}$/.test(data.bin)) {
        throw new Error(data.error ?? "Could not identify that building.");
      }

      const details = new URLSearchParams({
        bin: data.bin,
        address: `${houseNumber} ${street}, New York, NY ${zip}`,
      });
      router.push(`/details?${details.toString()}`);
      return { bin: data.bin };
    } catch (error) {
      setLookupError(
        error instanceof Error
          ? error.message
          : "Could not load that building. Please try again.",
      );
      return null;
    } finally {
      setLookingUp(false);
    }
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
          {lookingUp && (
            <p className="mt-3 text-xs text-white/50" role="status">
              Loading building records...
            </p>
          )}
          {lookupError && (
            <p className="mt-3 text-sm text-red-300" role="alert">
              {lookupError}
            </p>
          )}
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
