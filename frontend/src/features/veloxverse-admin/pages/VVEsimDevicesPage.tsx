import { useEffect, useState } from 'react'
import { Pencil, Plus, Search, Smartphone, Trash2 } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Input from '@/components/ui/Input'
import Modal from '@/components/ui/Modal'
import Skeleton from '@/components/ui/Skeleton'
import Switch from '@/components/ui/Switch'
import { useToast } from '@/app/providers/ToastProvider'
import { cn } from '@/lib/utils'
import { auditErrorText } from '../audit'
import { AuditErrorState } from '../components/audit/AuditUI'
import { draftFromGuide, guideErrors, guideInput, searchGuides, type GuideDraft } from '../esimDevices'
import { useVVDeleteEsimDevice, useVVEsimDevices, useVVSaveEsimDevice } from '../hooks/useVVEsimDevices'
import type { EsimDeviceGuide } from '../types'

function LinesField({ id, label, hint, placeholder, value, error, rows, onChange }: {
  id: string; label: string; hint: string; placeholder: string; value: string; error?: string; rows: number; onChange: (v: string) => void
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-gray-700">{label}</label>
      <textarea
        id={id}
        rows={rows}
        value={value}
        placeholder={placeholder}
        aria-invalid={!!error}
        aria-describedby={`${id}-hint`}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2',
          error ? 'border-red-400 focus:ring-red-200' : 'border-gray-300 focus:border-indigo-500 focus:ring-indigo-100'
        )}
      />
      <p id={`${id}-hint`} className={cn('mt-1.5 text-xs', error ? 'text-red-500' : 'text-gray-500')}>{error ?? hint}</p>
    </div>
  )
}

function GuideModal({ guide, guides, onClose }: { guide: EsimDeviceGuide | null; guides: EsimDeviceGuide[]; onClose: () => void }) {
  const save = useVVSaveEsimDevice()
  const { showToast } = useToast()
  const [draft, setDraft] = useState<GuideDraft>(() => draftFromGuide(guide, guides))
  const [tried, setTried] = useState(false)
  const errors = guideErrors(draft, guide, guides)
  const shown = tried ? errors : {}
  const set = (patch: Partial<GuideDraft>) => setDraft((d) => ({ ...d, ...patch }))

  function submit() {
    setTried(true)
    if (Object.keys(errors).length || save.isPending) return
    save.mutate(
      { id: guide?.id, input: guideInput(draft, guide) },
      {
        onSuccess: (saved) => {
          showToast({ type: 'success', title: guide ? 'Changes saved' : 'Brand added', message: `${saved.brand} is up to date in VeloxVerse.` })
          onClose()
        },
      }
    )
  }

  return (
    <Modal
      open
      onClose={() => !save.isPending && onClose()}
      title={guide ? `Edit ${guide.brand}` : 'Add a brand'}
      description="Customers see this when they add a device in VeloxVerse."
      size="lg"
      fullScreenOnMobile
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Cancel</Button>
          <Button onClick={submit} loading={save.isPending}>{guide ? 'Save changes' : 'Add brand'}</Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
          <Input id="guide-brand" label="Brand" placeholder="e.g. Google Pixel" value={draft.brand} error={shown.brand} onChange={(e) => set({ brand: e.target.value })} />
          <Input id="guide-order" label="Position" inputMode="numeric" value={draft.sortOrder} error={shown.sortOrder} helperText="1 shows first" onChange={(e) => set({ sortOrder: e.target.value })} />
        </div>
        <LinesField id="guide-models" label="Supported devices" rows={5} hint='One per line. "iPhone 11 & later" also covers higher numbers, such as iPhone 15.' placeholder={'iPhone 11 & later\niPad (6th gen) & later'} value={draft.modelsText} error={shown.models} onChange={(modelsText) => set({ modelsText })} />
        <LinesField id="guide-steps" label="How to check (optional)" rows={4} hint="One step per line, in order. Leave empty to show only the device list." placeholder={'Open Settings\nGo to Cellular\nLook for "Add eSIM"'} value={draft.stepsText} error={shown.steps} onChange={(stepsText) => set({ stepsText })} />
        <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 px-3.5 py-3">
          <div>
            <p className="text-sm font-medium text-gray-900">Show to customers</p>
            <p className="text-xs text-gray-500">Turn off to hide this brand without deleting it.</p>
          </div>
          <Switch checked={draft.isActive} onChange={(isActive) => set({ isActive })} label={draft.isActive ? 'Shown' : 'Hidden'} />
        </div>
        {save.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{auditErrorText(save.error, 'Could not save this brand.')}</p>}
      </form>
    </Modal>
  )
}

function GuideCard({ guide, onEdit, onDelete }: { guide: EsimDeviceGuide; onEdit: () => void; onDelete: () => void }) {
  const steps = guide.hasSteps ? guide.steps.length : 0
  return (
    <Card padding="sm" className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-words text-sm font-semibold text-gray-900">{guide.brand}</h2>
            <Badge variant={guide.isActive ? 'success' : 'neutral'}>{guide.isActive ? 'Shown' : 'Hidden'}</Badge>
          </div>
          <p className="mt-0.5 text-xs text-gray-500">
            Position {guide.sortOrder} · {steps ? `${steps} step${steps === 1 ? '' : 's'} to check` : 'no steps'}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${guide.brand}`}><Pencil size={15} /></Button>
          <Button variant="ghost" size="sm" className="text-red-600 hover:bg-red-50" onClick={onDelete} aria-label={`Delete ${guide.brand}`}><Trash2 size={15} /></Button>
        </div>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {guide.supportedModels.map((m) => (
          <li key={m} className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-700">{m}</li>
        ))}
        {guide.supportedModels.length === 0 && <li className="text-xs text-amber-700">No devices listed</li>}
      </ul>
    </Card>
  )
}

/** The phones, tablets and watches VeloxVerse tells customers can use an eSIM, by brand. */
export default function VVEsimDevicesPage() {
  const guides = useVVEsimDevices()
  const remove = useVVDeleteEsimDevice()
  const { showToast } = useToast()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<EsimDeviceGuide | 'new' | null>(null)
  const [deleting, setDeleting] = useState<EsimDeviceGuide | null>(null)

  useEffect(() => {
    document.title = 'eSIM devices'
  }, [])

  const all = guides.data ?? []
  const rows = searchGuides(all, q)

  function confirmDelete() {
    if (!deleting) return
    remove.mutate(deleting.id, {
      onSuccess: () => {
        showToast({ type: 'success', title: 'Brand deleted', message: `${deleting.brand} is no longer shown to customers.` })
        setDeleting(null)
      },
      onError: (err) => showToast({ type: 'error', title: 'Could not delete', message: auditErrorText(err) }),
    })
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">eSIM devices</h1>
          <p className="mt-1 text-sm text-gray-500">Which devices support eSIM. Customers see this when they add a device; changes show straight away.</p>
        </div>
        <Button onClick={() => setEditing('new')} disabled={!guides.data}><Plus size={16} /> Add brand</Button>
      </div>

      {guides.isError ? (
        <Card><AuditErrorState error={guides.error} onRetry={() => guides.refetch()} /></Card>
      ) : guides.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <>
          <div className="max-w-md">
            <Input aria-label="Search brands and devices" placeholder="Search a brand or device" value={q} onChange={(e) => setQ(e.target.value)} leftIcon={<Search size={16} />} />
          </div>
          {rows.length ? (
            <div className="grid items-start gap-4 md:grid-cols-2">
              {rows.map((g) => <GuideCard key={g.id} guide={g} onEdit={() => setEditing(g)} onDelete={() => setDeleting(g)} />)}
            </div>
          ) : (
            <Card className="flex flex-col items-center gap-2 py-12 text-center">
              <Smartphone className="h-7 w-7 text-gray-300" />
              <p className="text-sm text-gray-500">{all.length ? 'No brand or device matches your search.' : 'No brands yet. Add the first one.'}</p>
            </Card>
          )}
        </>
      )}

      {editing && <GuideModal guide={editing === 'new' ? null : editing} guides={all} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => !remove.isPending && setDeleting(null)}
        onConfirm={confirmDelete}
        loading={remove.isPending}
        danger
        title={`Delete ${deleting?.brand ?? ''}?`}
        confirmLabel="Delete"
        message="Customers will no longer see this brand or its devices. Devices they already saved stay. This can't be undone; to hide it for now, edit it and turn off “Show to customers”."
      />
    </div>
  )
}
