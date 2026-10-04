import Link from "next/link";

export default function Footer() {
  return (
    <footer className="relative z-20 border-t border-white/10 bg-[#060608]">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-6 px-6 py-8 text-center sm:grid-cols-3 sm:text-left">
        <div className="justify-self-center sm:justify-self-start">
          <div className="flex items-center justify-center gap-2 sm:justify-start">
            <span className="h-1.5 w-1.5 rounded-full bg-white/70" />
            <span className="text-sm font-medium text-white/80">
              Nest Watch
            </span>
          </div>
          <p className="mt-1 text-xs text-white/35">
            Open NYC housing data, searchable by address.
          </p>
        </div>

        <div className="flex items-center justify-center gap-6 text-xs text-white/40">
          <Link href="/about" className="transition-colors hover:text-white/70">
            About
          </Link>
          <Link
            href="/privacy"
            className="transition-colors hover:text-white/70"
          >
            Privacy
          </Link>
          <a
            href="https://github.com/weijiej2964/nest-watch"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-white/70"
          >
            GitHub
          </a>
        </div>

        <p className="justify-self-center text-xs text-white/25 sm:justify-self-end">
          © 2026 Nest Watch
        </p>
      </div>
    </footer>
  );
}
