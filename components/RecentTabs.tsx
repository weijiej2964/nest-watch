"use client";

import { useState } from "react";
import type { Dataset } from "@/types/areaTypes";

const tabs = [
  { key: "hpd", label: "HPD violations" },
  { key: "dob", label: "DOB complaints" },
  { key: "complaints311", label: "311 complaints" },
] as const;

type Key = (typeof tabs)[number]["key"];

export default function RecentTabs({ data }: { data: Record<Key, Dataset> }) {
  const [active, setActive] = useState<Key>("hpd");
  const rows = data[active].recent;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActive(t.key)}
            className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
              active === t.key
                ? "bg-white text-[#060608] font-medium"
                : "border border-white/10 text-white/50 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ul className="mt-5 divide-y divide-white/[0.06]">
        {rows.map((r) => (
          <li
            key={r.id}
            className="flex items-center justify-between gap-4 py-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm text-white/80">{r.title}</p>
              <p className="mt-0.5 truncate text-xs text-white/35">
                {r.address} · {r.date}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] ${
                r.open
                  ? "bg-amber-400/10 text-amber-300"
                  : "bg-white/[0.06] text-white/40"
              }`}
            >
              {r.open ? "Open" : "Closed"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
