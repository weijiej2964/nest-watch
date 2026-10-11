"use client";

import { useState, FormEvent } from "react";

export default function AreaSearch({
  onSearch,
  invalidZip,
}: {
  onSearch: (value: string) => void;
  invalidZip: boolean;
}) {
  const [query, setQuery] = useState("");

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    onSearch(trimmed);
  }

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <label
        htmlFor="area"
        className="mb-2 block text-xs font-medium tracking-wide text-white/50"
      >
        Zip code
      </label>

      {invalidZip ? (
        <p className="text-red-600 text-[12px] font-bold">
          Invalid NYC Zip Code
        </p>
      ) : null}
      <div className="flex gap-2">
        <input
          id="area"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Try 11215"
          autoComplete="off"
          inputMode="numeric"
          className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[15px] text-white placeholder:text-white/30 outline-none transition-colors focus:border-white/25 focus:bg-white/[0.06]"
        />

        <button
          type="submit"
          className="shrink-0 rounded-lg bg-white px-5 py-2.5 text-[15px] font-medium text-[#060608] transition-opacity hover:opacity-90"
        >
          Search
        </button>
      </div>

      <p className="mt-2 text-xs text-white/30">
        Enter a 5-digit NYC zip code.
      </p>
    </form>
  );
}
