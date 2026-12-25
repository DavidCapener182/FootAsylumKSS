/** Keep the list's footprint while the server is loading. No simulated counts or percentages. */
export function LoadingRows({ label }: { label: string }) {
  return (
    <div role="status" className="space-y-3 py-2">
      <p className="text-sm font-medium text-[#405448]">{label}</p>
      <div aria-hidden className="grid gap-3 motion-safe:animate-pulse">
        {[0, 1, 2].map(row => (
          <div key={row} className="flex items-center gap-4 rounded-xl border border-[#dbe1d8] bg-white p-4">
            <div className="flex-1 space-y-2.5">
              <div className="h-3.5 w-2/5 max-w-[17rem] rounded bg-[#dce4d9]" />
              <div className="h-3 w-2/3 max-w-sm rounded bg-[#edf0ea]" />
            </div>
            <div className="h-6 w-14 rounded-full bg-[#edf0ea]" />
          </div>
        ))}
      </div>
    </div>
  )
}
