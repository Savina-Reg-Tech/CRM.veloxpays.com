import { Info } from 'lucide-react'

/** Says so when VeloxVerse is not yet checking for changes, or not yet telling customers. */
export default function AirlineChangeMode({ mode }: { mode: string }) {
  if (mode !== 'off' && mode !== 'read') return null
  return (
    <div role="status" className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0">
        {mode === 'off'
          ? 'Checking for airline changes is switched off. New changes will not appear here.'
          : 'Trial mode: changes appear here, but customers are not told and nothing is confirmed to TravelFusion.'}
      </p>
    </div>
  )
}
