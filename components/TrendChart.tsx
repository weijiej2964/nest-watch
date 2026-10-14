export default function TrendChart({
  values,
  months,
}: {
  values: number[];
  months: string[];
}) {
  const max = Math.max(...values, 1);

  return (
    <div>
      <div className="flex h-24 items-end gap-1.5">
        {values.map((v, i) => (
          <div
            key={i}
            title={`${months[i]}: ${v.toLocaleString()}`}
            className={`flex-1 rounded-sm ${
              i === values.length - 1 ? "bg-white/70" : "bg-white/20"
            }`}
            style={{ height: `${Math.max((v / max) * 100, 4)}%` }}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-white/30">
        <span>{months[0]}</span>
        <span>{months[months.length - 1]}</span>
      </div>
    </div>
  );
}
