
"use client";

import { useState, useEffect, useRef } from "react";
import type { PhotonSuggestion } from "@/types/photon";
import { useAuth } from "@/auth/auth";
import { db } from "@/auth/firebase/client";
import {
  addDoc,
  collection,
  getDocs,
  orderBy,
  query as firestoreQuery,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";

export default function Search({
  onSelect,
}: {
  onSelect: (
    houseNumber: string,
    street: string,
    zip: string,
  ) => Promise<{ bin: string } | null>;
}) {
  const [searchText, setSearchText] = useState("");
  const { user } = useAuth();
  const [suggestions, setSuggestions] = useState<PhotonSuggestion[]>([]);
  const [loading, setLoading] = useState(false);

  const debounceTimer =
    useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortController = useRef<AbortController | null>(null);

  async function saveRecentSearch(address: string, bin?: string) {
    if (!user) return;

    const searchesRef = collection(
      db,
      "users",
      user.uid,
      "recentSearches"
    );

    await addDoc(searchesRef, {
      address,
      ...(bin ? { bin } : {}),
      searchedAt: serverTimestamp(),
    });

    // Keep only the 10 newest searches.
    const snapshot = await getDocs(
      firestoreQuery(
        searchesRef,
        orderBy("searchedAt", "desc")
      )
    );

    const oldSearches = snapshot.docs.slice(10);

    // Firestore batches support up to 500 writes.
    for (let i = 0; i < oldSearches.length; i += 500) {
      const batch = writeBatch(db);

      oldSearches.slice(i, i + 500).forEach((searchDoc) => {
        batch.delete(searchDoc.ref);
      });

      await batch.commit();
    }
  }

  useEffect(() => {
    // Don't search on empty input.
    if (!searchText.trim()) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    // Reset the timer whenever the input changes.
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    debounceTimer.current = setTimeout(async () => {
      // Cancel any previous request.
      abortController.current?.abort();
      abortController.current = new AbortController();

      setLoading(true);

      try {
        const res = await fetch(
          `/api/photon?q=${encodeURIComponent(searchText)}`,
          {
            signal: abortController.current.signal,
          }
        );

        if (!res.ok) {
          throw new Error(`Search request failed: ${res.status}`);
        }

        const data = await res.json();
        setSuggestions(data.features ?? []);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          console.error("Search failed:", err);
          setSuggestions([]);
        }
      } finally {
        setLoading(false);
      }
    }, 300);

    // Cleanup when the input changes or component unmounts.
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, [searchText]);

  useEffect(() => {
    return () => {
      abortController.current?.abort();

      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, []);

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
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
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
                onClick={async () => {
                  const houseNumber = s.properties.housenumber;
                  const street = s.properties.street;
                  const postcode = s.properties.postcode;
                  const city = s.properties.city;

                  if (!houseNumber || !street || !postcode) return;

                  const address = [
                    [houseNumber, street]
                      .filter(Boolean)
                      .join(" "),
                    city,
                    postcode,
                  ]
                    .filter(Boolean)
                    .join(", ");

                  setSearchText(address);
                  setSuggestions([]);

                  // Keep the existing property lookup.
                  try {
                    const building = await onSelect(houseNumber, street, postcode);
                    await saveRecentSearch(address, building?.bin);
                  } catch (err) {
                    console.error(
                      "Failed to load or save recent search:",
                      err
                    );
                  }
                }}
              >
                <span className="text-white">
                  {s.properties.housenumber}{" "}
                  {s.properties.street}
                </span>

                {s.properties.city && (
                  <span className="text-white/40">
                    , {s.properties.city}
                  </span>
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
