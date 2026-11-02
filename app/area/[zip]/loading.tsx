export default function LoadingZipDetailPage() {
  return (
    <main className="min-h-screen animate-pulse bg-[#08080b] text-white">
      <div className="border-b border-white/[0.07] px-5 pb-10 pt-8 sm:px-8">
        <div className="h-3 w-28 rounded bg-white/10" />
        <div className="mt-12 h-12 w-64 rounded-lg bg-white/10" />
        <div className="mt-4 h-4 max-w-xl rounded bg-white/[0.06]" />
        <div className="mt-8 h-11 w-64 rounded-xl bg-white/[0.08]" />
      </div>
      <div className="mx-auto max-w-7xl space-y-5 px-5 py-8 sm:px-8">
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-32 rounded-2xl border border-white/[0.07] bg-white/[0.025]" />
          ))}
        </div>
        <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
          <div className="h-80 rounded-2xl border border-white/[0.07] bg-white/[0.025]" />
          <div className="h-80 rounded-2xl border border-white/[0.07] bg-white/[0.025]" />
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="h-48 rounded-2xl border border-white/[0.07] bg-white/[0.025]" />
          <div className="h-48 rounded-2xl border border-white/[0.07] bg-white/[0.025]" />
        </div>
      </div>
    </main>
  );
}
