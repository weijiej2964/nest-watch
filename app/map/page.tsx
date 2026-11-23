import CityBackdrop from "@/components/CityBackdrop";
import ZipHeatMap from "@/components/ZipHeatMap";

export const metadata = { title: "NYC violation map" };

export default function MapPage() {
  return (
    <main className="min-h-screen bg-[#060608]">
      <div className="relative h-[32vh] min-h-[240px] overflow-hidden">
        <CityBackdrop />
        <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col justify-end px-6 pb-8">
          <p className="text-xs font-medium tracking-wide text-white/50">Citywide view</p>
          <h1 className="mt-3 text-5xl font-light leading-[1.1] text-white sm:text-6xl">
            Violation <span className="italic text-white/60">map.</span>
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/50">
            Every NYC zip code, sized and colored by HPD housing violations. Hover a zone to preview it.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-6 pb-16 pt-6">
        <ZipHeatMap />
      </div>
    </main>
  );
}