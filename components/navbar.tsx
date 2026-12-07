"use client";

import Link from "next/link";

export function Navbar() {
  return (
    <nav className="absolute top-0 left-0 z-50 w-full px-8 py-6">
      <div className="mx-auto flex max-w-7xl items-center justify-between">
        <Link
          href="/"
          className="text-lg font-semibold tracking-tight text-white"
        >
          Nest-Watch
        </Link>

        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="text-sm text-white/70 transition hover:text-white"
          >
            Home
          </Link>

           <Link
            href="/map"
            className="text-sm text-white/70 transition hover:text-white"
          >
            Interactive Map
          </Link>

          <Link
            href="/login"
            className="text-sm text-white/70 transition hover:text-white"
          >
            Sign in
          </Link>
        </div>
      </div>
    </nav>
  );
}