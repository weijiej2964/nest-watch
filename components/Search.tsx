"use client";

import { useState, useEffect, useRef } from "react";
import type { PhotonSuggestion } from "@/types/photon";

export default function Search({ onSelect }: { onSelect: Function }) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PhotonSuggestion[]>([]);
  const [loading, setLoading] = useState(false);

  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortController = useRef<AbortController | null>(null);

  useEffect(() => {
    // don't search on empty input
    if (!query.trim()) {
      setSuggestions([]);
      return;
    }

    // reset the timer every time query changes
    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    debounceTimer.current = setTimeout(async () => {
      // cancel any previous in-flight request
      abortController.current?.abort();
      abortController.current = new AbortController();

      setLoading(true);
      try {
        const res = await fetch(`/api/photon?q=${encodeURIComponent(query)}`, {
          signal: abortController.current.signal,
        });
        const data = await res.json();
        setSuggestions(data.features ?? []);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          console.error("Search failed:", err);
        }
      } finally {
        setLoading(false);
      }
    }, 300);

    // cleanup if query changes again before 300ms is up
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [query]);

  return (
    <div className="w-full">
      <label
        htmlFor="address"
        className="mb-2 block text-xs font-medium tracking-wide text-white/50"
      >
        Address
      </label>

      <div className="relative">
        <input
          id="address"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="350 5th Avenue, New York"
          autoComplete="off"
          className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[15px] text-white placeholder:text-white/30 outline-none transition-colors focus:border-white/25 focus:bg-white/[0.06]"
        />

        {loading && (
          <div className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2">
            <div className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-white/20 border-t-white/60" />
          </div>
        )}

        {suggestions.length > 0 && (
          <ul className="absolute z-10 mt-1.5 max-h-60 w-full overflow-auto rounded-lg border border-white/10 bg-[#111116] shadow-xl shadow-black/40">
            {suggestions.map((s, i) => (
              <li
                key={i}
                className="cursor-pointer border-b border-white/[0.06] px-3.5 py-2.5 text-[14px] text-white/80 transition-colors last:border-b-0 hover:bg-white/[0.06] hover:text-white"
                onClick={() => {
                  setQuery(
                    `${s.properties.name ?? ""} ${s.properties.housenumber ?? ""} ${s.properties.street ?? ""}`.trim(),
                  );
                  setSuggestions([]);
                  onSelect(
                    s.properties.housenumber,
                    s.properties.street,
                    s.properties.postcode,
                  );
                }}
              >
                <span className="text-white">
                  {s.properties.housenumber} {s.properties.street}
                </span>
                {s.properties.city && (
                  <span className="text-white/40">, {s.properties.city}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-2 text-xs text-white/30">
        Start typing to see matching addresses.
      </p>
    </div>
  );
}
