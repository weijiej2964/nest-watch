import Link from "next/link";
import CityBackdrop from "@/components/CityBackdrop";

export const metadata = {
  title: "About | Nest Watch",
  description:
    "Nest Watch shows the violation record of any NYC building, using open city data.",
};

const features = [
  {
    title: "Search by address",
    text: "Pick an address from the list and we find the building and its record.",
  },
  {
    title: "See the history",
    text: "Open violations, complaints and permits for each building in one place.",
  },
  {
    title: "Check the area",
    text: "Look up a zip code to see how it ranks: cleanest, highest risk, most improved.",
  },
  {
    title: "Bookmark and compare",
    text: "Save buildings and put them side by side before you decide.",
  },
  {
    title: "Check the surrounding",
    text: "Explore the heatmap to learn about violations and complaints in the surrounding areas.",
  },
  {
    title: "Check the price",
    text: "Check the rent price of a building with a simple click.",
  },
];

const sources = [
  { name: "HPD", note: "Housing problems like heat, mold and pests" },
  { name: "DOB / ECB", note: "Building and construction violations" },
  { name: "311", note: "Complaints from people who live nearby" },
];

const team = [
  { name: "Weijie Jiang", role: "" },
  {
    name: "Claudio Andre Hernandez Zavala",
    role: "",
  },
  { name: "Albert Bagdasarov", role: "" },
];

export default function AboutPage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#060608]">
      <CityBackdrop />

      <div className="relative z-10 mx-auto w-full max-w-2xl px-6 py-20 mt-40">
        {/* Intro */}
        <section className="text-center">
          <p className="text-xs font-medium tracking-wide text-white/50">
            About Nest Watch
          </p>

          <h1 className="mt-5 text-5xl font-light leading-[1.1] text-white sm:text-6xl">
            Know the building
            <br />
            before <span className="italic text-white/60">you move in.</span>
          </h1>

          <p className="mx-auto mt-6 max-w-md text-[15px] leading-relaxed text-white/50">
            Nest Watch pulls New York City&apos;s public housing records into
            one page for each address, so renters and buyers can see a
            building&apos;s past before they decide.
          </p>

          <Link
            href="/"
            className="mt-10 inline-block rounded-full border border-white/15 px-6 py-2.5 text-sm text-white/80 transition-colors hover:border-white/30 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            Search an address
          </Link>
        </section>

        {/* What you can do */}
        <section className="mt-24">
          <h2 className="text-center text-2xl font-light text-white">
            What you can do
          </h2>
          <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {features.map((f) => (
              <div key={f.title} className="border-t border-white/10 pt-4">
                <h3 className="text-sm font-medium text-white/80">{f.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-white/50">
                  {f.text}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Data */}
        <section className="mt-24 text-center">
          <h2 className="text-2xl font-light text-white">
            Where the data{" "}
            <span className="italic text-white/60">comes from</span>
          </h2>
          <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-white/50">
            All of it is NYC Open Data. We don&apos;t invent scores. Area
            rankings use open violations per 1,000 homes, so big neighborhoods
            are treated fairly.
          </p>

          <div className="mt-10 flex items-start justify-center gap-8 text-xs text-white/35">
            {sources.map((s, i) => (
              <div key={s.name} className="flex items-start gap-8">
                {i > 0 && <span className="h-12 w-px bg-white/10" />}
                <span className="flex max-w-[9rem] flex-col items-center gap-1">
                  <span className="text-sm font-medium text-white/70">
                    {s.name}
                  </span>
                  {s.note}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Team */}
        <section className="mt-24 text-center">
          <h2 className="text-2xl font-light text-white">Who built it</h2>
          <p className="mt-4 text-[15px] text-white/50">
            Three computer science students at Hunter College.
          </p>
          <ul className="mt-10 grid gap-8 sm:grid-cols-3">
            {team.map((t) => (
              <li key={t.name} className="flex flex-col items-center gap-1">
                <span className="text-sm font-medium text-white/70">
                  {t.name}
                </span>
                <span className="text-xs text-white/35">{t.role}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
