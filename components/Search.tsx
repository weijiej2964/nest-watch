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
    <div className="relative w-full max-w-md">
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Enter an address..."
        className="w-full border rounded px-3 py-2"
      />

      {loading && <p className="text-sm text-gray-500 mt-1">Searching...</p>}

      {suggestions.length > 0 && (
        <ul className="absolute z-10 bg-white border rounded w-full mt-1 max-h-60 overflow-auto">
          {suggestions.map((s, i) => (
            <li
              key={i}
              className="px-3 py-2 hover:bg-gray-100 cursor-pointer"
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
              {s.properties.name} {s.properties.housenumber}{" "}
              {s.properties.street}, {s.properties.city}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
