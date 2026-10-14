import type { Slice } from "@/types/areaTypes";

export default function BarList({
  items,
  tones,
}: {
  items: Slice[];
  tones?: string[]; // optional bar color classes, one per item
}) {
  const max = Math.max(...items.map((i) => i.value), 1);

  return (
    <ul className="space-y-3">
      {items.map((item, i) => (
        <li key={item.label}>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-white/70">{item.label}</span>
            <span className="text-white/50">{item.value.toLocaleString()}</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={`h-full rounded-full ${tones?.[i] ?? "bg-white/50"}`}
              style={{ width: `${(item.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
