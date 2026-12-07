"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/auth/auth";
import { useRouter } from "next/navigation";

const navLinks = [
  { href: "/", label: "Search" },
  { href: "/area", label: "Area" },
  { href: "/map", label: "Interactive Map" },
  { href: "/profile#bookmarks", label: "Saved" },
  { href: "/about", label: "About" },
];

export default function Header() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { user, loading } = useAuth();

  function handleProfileClick() {
    setOpen(false);
    if (loading) return;
    router.push(user ? "/profile" : "/login");
  }

  return (
    <header className="absolute inset-x-0 top-0 z-20 border-b border-white/10 bg-black/30 backdrop-blur-md">
      <div className="mx-auto grid max-w-6xl grid-cols-2 items-center px-6 py-4 sm:grid-cols-[1fr_auto_1fr]">
        <Link href="/" className="flex items-center gap-2 justify-self-start">
          <span className="h-2 w-2 rounded-full bg-white" />
          <span className="text-[15px] font-medium text-white">Nest Watch</span>
        </Link>

        <nav className="hidden items-center gap-8 text-sm text-white/50 sm:flex sm:justify-self-center">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="transition-colors hover:text-white"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <button
          type="button"
          onClick={handleProfileClick}
          className="hidden justify-self-end rounded-full bg-white px-4 py-1.5 text-sm font-medium text-[#060608] transition-opacity hover:opacity-90 sm:inline-block"
        >
          Profile
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          className="justify-self-end text-white/70 transition-colors hover:text-white sm:hidden"
        >
          {open ? (
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
            >
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          ) : (
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
            >
              <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
            </svg>
          )}
        </button>
      </div>

      {open && (
        <div className="border-t border-white/10 bg-[#060608]/95 backdrop-blur-md sm:hidden">
          <nav className="flex flex-col gap-1 px-6 py-4">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-md px-2 py-2.5 text-[15px] text-white/70 transition-colors hover:bg-white/5 hover:text-white"
              >
                {link.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={handleProfileClick}
              className="mt-2 rounded-full bg-white px-4 py-2 text-center text-sm font-medium text-[#060608]"
            >
              Profile
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
