export default function StatCard({
  label,
  total,
  open,
}: {
  label: string;
  total: number;
  open: number;
}) {
  const pct = total > 0 ? Math.round((open / total) * 100) : 0;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm">
      <p className="text-xs font-medium tracking-wide text-white/50">{label}</p>
      <p className="mt-3 text-4xl font-light text-white">
        {total.toLocaleString()}
      </p>
      <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-white/60"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-white/40">
        {open.toLocaleString()} still open ({pct}%)
      </p>
    </div>
  );
}
