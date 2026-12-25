import { LoadingRows } from '@/components/ui/loading-rows'

export default function LoadingActions() {
  return (
    <div className="space-y-4 sm:px-6 sm:py-5 lg:px-8">
      <h1 className="workspace-title text-xl sm:text-3xl">Actions</h1>
      <div aria-hidden className="h-32 rounded-2xl bg-[#212c23] md:h-28" />
      <LoadingRows label="Loading actions…" />
    </div>
  )
}
