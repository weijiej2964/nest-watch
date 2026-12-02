import Link from "next/link";
import CityBackdrop from "@/components/CityBackdrop";

export const metadata = {
  title: "Privacy | Nest Watch",
  description: "What Nest Watch collects, why, and how it is used.",
};

const sections = [
  {
    title: "What we collect",
    items: [
      "Account info, like your email, if you sign in. Sign-in is handled by Firebase.",
      "Your bookmarks, so you can find and compare buildings later.",
      "The addresses you search for, while the search is happening.",
    ],
  },
  {
    title: "What we don't collect",
    items: [
      "You don't need an account to search. Searching is free.",
      "We don't sell your data or show ads.",
      "The housing records on this site are public city data. They are about buildings, not about you.",
    ],
  },
  {
    title: "Other services we use",
    items: [
      "NYC Geoclient suggests addresses as you type, so the text you type is sent to it.",
      "NYC Geoclient and NYC Open Data look up the building and its records.",
      "Firebase stores accounts, bookmarks and saved area stats.",
    ],
  },
  {
    title: "How we use it",
    items: [
      "To run the site: find buildings, show records, and save your bookmarks.",
      "To keep area stats fast, we save city data in Firestore. This is public data, not personal data.",
    ],
  },
  {
    title: "Your choices",
    items: [
      "You can remove any bookmark at any time.",
      "You can ask us to delete your account and the data tied to it.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#060608]">
      <CityBackdrop />

      <div className="relative z-10 mx-auto w-full max-w-2xl px-6 py-20 mt-30">
        <header className="text-center">
          <p className="text-xs font-medium tracking-wide text-white/50">
            Privacy
          </p>
          <h1 className="mt-5 text-5xl font-light leading-[1.1] text-white sm:text-6xl">
            Your data,
            <br />
            <span className="italic text-white/60">kept simple.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-md text-[15px] leading-relaxed text-white/50">
            Nest Watch is a student project. Here is what we collect, why, and
            who else touches it.
          </p>
          <p className="mt-4 text-xs text-white/35">
            Last updated November 26, 2026
          </p>
        </header>

        <div className="mt-20 space-y-12">
          {sections.map((s) => (
            <section key={s.title} className="border-t border-white/10 pt-6">
              <h2 className="text-lg font-light text-white">{s.title}</h2>
              <ul className="mt-4 space-y-3">
                {s.items.map((item) => (
                  <li
                    key={item}
                    className="text-[15px] leading-relaxed text-white/50"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <section className="border-t border-white/10 pt-6">
            <h2 className="text-lg font-light text-white">Questions</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-white/50">
              Email us at{" "}
              <a
                href="mailto:contact@example.com"
                className="text-white/80 underline decoration-white/20 underline-offset-4 hover:text-white"
              >
                placehold for a new gmail.
              </a>
              . We may update this page as the project grows, and the date above
              will change when we do.
            </p>
          </section>
        </div>

        <div className="mt-16 text-center">
          <Link
            href="/"
            className="inline-block rounded-full border border-white/15 px-6 py-2.5 text-sm text-white/80 transition-colors hover:border-white/30 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            Back to search
          </Link>
        </div>
      </div>
    </main>
  );
}
