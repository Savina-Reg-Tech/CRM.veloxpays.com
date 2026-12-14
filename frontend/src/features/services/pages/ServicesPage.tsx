import { useState, type FormEvent } from 'react'
import { Pencil, Plus, RefreshCw } from 'lucide-react'
import { useToast } from '@/app/providers/ToastProvider'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Modal from '@/components/ui/Modal'
import Switch from '@/components/ui/Switch'
import { Table } from '@/components/ui/Table'
import type { ServiceCatalogItem } from '@/types'
import { useAllServices, useCreateService, useUpdateService } from '../hooks/useServices'

function errorText(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback
}

/** "Car hire" → "CAR_HIRE" */
function codeFromName(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^[_0-9]+/, '').slice(0, 32).replace(/_+$/, '')
}

const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,31}$/

/** Add (no `service`) or edit. */
function ServiceFormModal({ service, onClose }: { service: ServiceCatalogItem | null; onClose: () => void }) {
  const { showToast } = useToast()
  const create = useCreateService()
  const update = useUpdateService()
  const [name, setName] = useState(service?.name ?? '')
  /** null = follow the name until someone types their own. */
  const [ownCode, setOwnCode] = useState<string | null>(service?.code ?? null)
  const [description, setDescription] = useState(service?.description ?? '')
  const [vendor, setVendor] = useState(service?.vendor ?? '')
  const [error, setError] = useState('')

  const code = ownCode ?? codeFromName(name)
  const codeError =
    code && !CODE_PATTERN.test(code)
      ? 'Use 2 to 32 letters, numbers or underscores, starting with a letter.'
      : undefined
  const saving = create.isPending || update.isPending

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const fields = { name: name.trim(), description: description.trim() || null, vendor: vendor.trim() || null }
    try {
      if (service) await update.mutateAsync({ id: service.id, input: fields })
      else await create.mutateAsync({ code, ...fields })
      showToast({ type: 'success', title: service ? 'Service updated' : 'Service added', message: fields.name })
      onClose()
    } catch (err) {
      setError(errorText(err, 'Could not save the service.'))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={service ? 'Edit service' : 'Add service'}
      description={service ? undefined : 'Staff can pick it on customer records as soon as it is added.'}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            type="submit"
            form="service-form"
            loading={saving}
            disabled={!name.trim() || (!service && !CODE_PATTERN.test(code))}
          >
            {service ? 'Save changes' : 'Add service'}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={submit} className="space-y-4">
        <Input label="Name" placeholder="e.g. Car hire" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        <Input
          label="Code"
          value={code}
          maxLength={32}
          disabled={!!service}
          onChange={(e) => setOwnCode(e.target.value.toUpperCase().replace(/\s+/g, '_') || null)}
          error={service ? undefined : codeError}
          helperText={service ? "The code can't be changed." : "Filled in from the name. It can't be changed later."}
        />
        <Input label="Provider (optional)" placeholder="e.g. Velox" value={vendor} maxLength={120} onChange={(e) => setVendor(e.target.value)} />
        <div>
          <label htmlFor="service-description" className="mb-1.5 block text-sm font-medium text-gray-700">
            Description (optional)
          </label>
          <textarea
            id="service-description"
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  )
}

/** The CRM's own service list: what staff can tick on a customer record. */
export default function ServicesPage() {
  const { showToast } = useToast()
  const { data: services = [], isLoading, isError, error, isFetching, refetch } = useAllServices()
  const toggle = useUpdateService()
  /** 'new' = add form, a service = edit form. */
  const [editing, setEditing] = useState<ServiceCatalogItem | 'new' | null>(null)

  const setEnabled = (service: ServiceCatalogItem, is_enabled: boolean) =>
    toggle.mutate(
      { id: service.id, input: { is_enabled } },
      {
        onSuccess: () => showToast({ type: 'success', title: `${service.name} is ${is_enabled ? 'on' : 'off'}` }),
        onError: (err) =>
          showToast({ type: 'error', title: 'Update failed', message: errorText(err, 'Could not update the service.') }),
      }
    )

  const columns = [
    {
      key: 'name',
      header: 'Service',
      className: 'min-w-[220px]',
      render: (s: ServiceCatalogItem) => (
        <>
          <p className="font-medium text-gray-900">{s.name}</p>
          {s.description && <p className="text-xs text-gray-500">{s.description}</p>}
        </>
      ),
    },
    { key: 'code', header: 'Code', render: (s: ServiceCatalogItem) => <span className="font-mono text-xs">{s.code}</span> },
    { key: 'vendor', header: 'Provider', render: (s: ServiceCatalogItem) => s.vendor ?? '—' },
    {
      key: 'is_enabled',
      header: 'Status',
      render: (s: ServiceCatalogItem) => (
        <Switch
          checked={s.is_enabled}
          disabled={toggle.isPending}
          onChange={(on) => setEnabled(s, on)}
          label={s.is_enabled ? 'On' : 'Off'}
        />
      ),
    },
    {
      key: 'actions',
      header: '',
      className: 'text-right',
      render: (s: ServiceCatalogItem) => (
        <Button variant="outline" size="sm" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}>
          <Pencil className="h-3.5 w-3.5" /> Edit
        </Button>
      ),
    },
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">Services</h1>
          <p className="mt-1 max-w-2xl text-sm text-gray-500">
            Services staff can pick on a customer record. Switching one off hides it from the customer form; customers who
            already have it keep it. This doesn&apos;t change the VeloxVerse app.
          </p>
        </div>
        <Button onClick={() => setEditing('new')}>
          <Plus className="h-4 w-4" /> Add service
        </Button>
      </div>

      {isError ? (
        <Card>
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-gray-700">{errorText(error, 'Could not load services.')}</p>
            <Button variant="outline" size="sm" loading={isFetching} onClick={() => void refetch()}>
              <RefreshCw className="h-4 w-4" /> Retry
            </Button>
          </div>
        </Card>
      ) : (
        <Table columns={columns} data={services} keyField="id" loading={isLoading} emptyMessage="No services yet." />
      )}

      {editing && <ServiceFormModal service={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
