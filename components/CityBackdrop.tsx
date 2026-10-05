export default function CityBackdrop() {
  // Deterministic "random" building heights/widths so SSR and client match.
  const buildings = [
    18, 34, 22, 48, 16, 40, 26, 54, 20, 36, 30, 46, 18, 58, 24, 38, 28, 44, 20,
    50, 32, 22, 42, 16, 36,
  ];

  const stars = [
    [6, 10],
    [14, 22],
    [22, 8],
    [31, 18],
    [40, 6],
    [48, 24],
    [57, 12],
    [65, 20],
    [73, 7],
    [81, 16],
    [89, 9],
    [10, 32],
    [26, 30],
    [52, 32],
    [77, 30],
    [93, 24],
  ];

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* base */}
      <div className="absolute inset-0 bg-[#060608]" />

      {/* stars */}
      {stars.map(([x, y], i) => (
        <span
          key={i}
          className="absolute h-[3px] w-[3px] rounded-full bg-white/40"
          style={{ left: `${x}%`, top: `${y}%` }}
        />
      ))}

      {/* skyline silhouette, anchored to the bottom */}
      <div className="absolute inset-x-0 bottom-0 flex h-[46%] items-end">
        {buildings.map((h, i) => (
          <div
            key={i}
            className="h-full flex-1 border-t border-white/[0.04] bg-[#0D0D12] last:border-r-0"
            style={{ height: `${h}%` }}
          >
            {/* a couple of lit windows per building, sparse */}
            {i % 3 === 0 && (
              <div className="mx-auto mt-3 h-1.5 w-1.5 rounded-[1px] bg-white/10" />
            )}
          </div>
        ))}
      </div>

      {/* soft vignette so foreground content stays readable */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/50" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/40 via-transparent to-black/10" />
    </div>
  );
}
