import CityBackdrop from "@/components/CityBackdrop";

function Bone({
  className = "",
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={style}
      className={`animate-pulse rounded-md bg-white/[0.07] ${className}`}
    />
  );
}

const cardClass =
  "rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm";

export default function Loading() {
  return (
    <main className="min-h-screen bg-[#060608]" aria-busy="true">
      <div className="relative h-[60vh] min-h-[300px] overflow-hidden">
        <CityBackdrop />
        <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col justify-end px-6 pb-10">
          <Bone className="mb-6 h-3 w-36" />
          <Bone className="h-3 w-44" />
          <Bone className="mt-4 h-12 w-56 sm:h-14" />
          <Bone className="mt-5 h-3 w-full max-w-md" />
          <Bone className="mt-2 h-3 w-2/3 max-w-xs" />
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className={cardClass}>
              <Bone className="h-3 w-28" />
              <Bone className="mt-4 h-9 w-24" />
              <Bone className="mt-5 h-1 w-full" />
              <Bone className="mt-3 h-3 w-32" />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className={cardClass}>
              <Bone className="h-4 w-32" />
              <Bone className="mt-2 h-3 w-44" />

              <div className="mt-5 space-y-4">
                {[0, 1, 2, 3].map((j) => (
                  <div key={j}>
                    <div className="flex justify-between">
                      <Bone className="h-3 w-24" />
                      <Bone className="h-3 w-8" />
                    </div>
                    <Bone className="mt-2 h-1.5 w-full" />
                  </div>
                ))}
              </div>

              <div className="mt-6 border-t border-white/[0.06] pt-5">
                <div className="flex h-24 items-end gap-1.5">
                  {[40, 55, 70, 60, 48, 52, 65, 58, 50, 75, 68, 54].map(
                    (h, k) => (
                      <Bone
                        key={k}
                        className="flex-1 rounded-sm"
                        style={{ height: `${h}%` }}
                      />
                    ),
                  )}
                </div>
                <div className="mt-2 flex justify-between">
                  <Bone className="h-2.5 w-7" />
                  <Bone className="h-2.5 w-7" />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Recent activity */}
        <div>
          <Bone className="mb-4 h-7 w-48" />
          <div className={cardClass}>
            <div className="flex gap-2">
              {[0, 1, 2].map((i) => (
                <Bone key={i} className="h-8 w-28 rounded-full" />
              ))}
            </div>
            <div className="mt-5 divide-y divide-white/[0.06]">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <div className="flex-1">
                    <Bone className="h-3.5 w-1/2" />
                    <Bone className="mt-2 h-3 w-1/3" />
                  </div>
                  <Bone className="h-5 w-14 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
