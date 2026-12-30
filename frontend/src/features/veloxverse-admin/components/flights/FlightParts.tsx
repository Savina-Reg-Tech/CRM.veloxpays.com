import type { ReactNode } from 'react'
import { Card } from '@/components/ui/Card'

export function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card padding="sm" className="min-w-0">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
        <span className="text-gray-400" aria-hidden>
          {icon}
        </span>
        {title}
      </h2>
      {children}
    </Card>
  )
}

/** Label above value on phones, side by side from `sm`. Empty values are left out. */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children == null || children === '' || children === false) return null
  return (
    <div className="flex flex-col gap-0.5 py-1.5 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <dt className="shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-gray-900 sm:text-right">{children}</dd>
    </div>
  )
}
