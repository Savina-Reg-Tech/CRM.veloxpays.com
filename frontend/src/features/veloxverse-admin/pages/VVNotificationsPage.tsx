import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Bell, CheckCircle2, CircleAlert, Info, Search, Send, TriangleAlert, User, Users, X } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Modal from '@/components/ui/Modal'
import Pagination from '@/components/ui/Pagination'
import Skeleton from '@/components/ui/Skeleton'
import { useToast } from '@/app/providers/ToastProvider'
import { useDebounce } from '@/hooks/useDebounce'
import { cn } from '@/lib/utils'
import { auditError, auditErrorText, formatAuditTime } from '../audit'
import { AuditErrorState } from '../components/audit/AuditUI'
import { useVVNotificationAudience, useVVNotificationSends, useVVSendNotification } from '../hooks/useVVNotifications'
import { useVVUsers } from '../hooks/useVVUsers'
import type { VVAdminUser, VVNotificationType } from '../types'

const TITLE_MAX = 160
const MESSAGE_MAX = 2000

const TYPES: { key: VVNotificationType; label: string; icon: typeof Info; tint: string }[] = [
  { key: 'INFO', label: 'Information', icon: Info, tint: 'text-blue-500' },
  { key: 'SUCCESS', label: 'Good news', icon: CheckCircle2, tint: 'text-emerald-500' },
  { key: 'WARNING', label: 'Warning', icon: TriangleAlert, tint: 'text-amber-500' },
  { key: 'ERROR', label: 'Problem', icon: CircleAlert, tint: 'text-red-500' },
]
const typeMeta = (key: string) => TYPES.find((t) => t.key === key) ?? TYPES[0]
const customers = (n: number) => `${n.toLocaleString('en-AU')} customer${n === 1 ? '' : 's'}`
const userName = (u: VVAdminUser) => u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email

/** The message as VeloxVerse shows it: plain text, line breaks kept. */
function Preview({ title, message, type }: { title: string; message: string; type: VVNotificationType }) {
  const { icon: Icon, tint } = typeMeta(type)
  return (
    <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4" data-testid="notification-preview">
      <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', tint)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className={cn('break-words font-medium', title ? 'text-gray-900' : 'text-gray-400')}>{title || 'Your title'}</p>
        <p className={cn('whitespace-pre-line break-words text-sm', message ? 'text-gray-600' : 'text-gray-400')}>{message || 'Your message'}</p>
        <p className="mt-1 text-xs text-gray-400">Just now</p>
      </div>
    </div>
  )
}

function CustomerPicker({ value, onChange, error }: { value: VVAdminUser | null; onChange: (u: VVAdminUser | null) => void; error?: string }) {
  const [q, setQ] = useState('')
  const search = useDebounce(q.trim(), 300)
  const ready = search.length >= 2
  const found = useVVUsers(1, { search, status: 'active', roles: ['USER', 'GUEST'] }, { enabled: ready && !value })

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-gray-900">{userName(value)}</p>
          <p className="truncate text-xs text-gray-500">{value.email}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => onChange(null)} aria-label="Choose another customer"><X size={15} /></Button>
      </div>
    )
  }
  return (
    <div>
      <Input id="notify-customer" label="Customer" autoComplete="off" placeholder="Search by name or email" value={q} error={error} onChange={(e) => setQ(e.target.value)} leftIcon={<Search size={16} />} />
      {ready && (
        <div className="mt-2 max-h-60 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
          {found.isError ? (
            <p className="px-3.5 py-3 text-sm text-red-600">{auditErrorText(found.error, 'Could not search customers.')}</p>
          ) : found.isLoading || search !== q.trim() ? (
            <p className="px-3.5 py-3 text-sm text-gray-500">Searching…</p>
          ) : !found.data?.users.length ? (
            <p className="px-3.5 py-3 text-sm text-gray-500">No active customer found.</p>
          ) : (
            found.data.users.map((u) => (
              <button key={u.id} type="button" onClick={() => onChange(u)} className="block w-full px-3.5 py-2.5 text-left hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none">
                <span className="block truncate text-sm font-medium text-gray-900">{userName(u)}</span>
                <span className="block truncate text-xs text-gray-500">{u.email}{u.role === 'GUEST' ? ' · guest' : ''}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

function Compose() {
  const audience = useVVNotificationAudience()
  const send = useVVSendNotification()
  const { showToast } = useToast()
  const [to, setTo] = useState<'USER' | 'ALL'>('USER')
  const [customer, setCustomer] = useState<VVAdminUser | null>(null)
  const [type, setType] = useState<VVNotificationType>('INFO')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [tried, setTried] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [checked, setChecked] = useState(false)
  // One id per message, kept until it is known to be sent: trying again after a lost reply can't send it twice.
  const requestId = useRef(crypto.randomUUID())

  const count = audience.data?.customers
  const errors = {
    customer: to === 'USER' && !customer ? 'Choose a customer.' : undefined,
    title: title.trim() ? undefined : 'Enter a title.',
    message: message.trim() ? undefined : 'Enter a message.',
  }
  const everyoneReady = to === 'USER' || !!count

  function review() {
    setTried(true)
    if (errors.customer || errors.title || errors.message || !everyoneReady) return
    send.reset()
    setChecked(false)
    setReviewing(true)
  }

  function confirm() {
    if (send.isPending || (to === 'ALL' && !checked)) return
    send.mutate(
      { requestId: requestId.current, userId: to === 'USER' ? customer!.id : null, title: title.trim(), message: message.trim(), type },
      {
        onSuccess: ({ recipients, alreadySent }) => {
          showToast({
            type: 'success',
            title: alreadySent ? 'Already sent' : 'Notification sent',
            message: alreadySent ? `It reached ${customers(recipients)} the first time and was not sent again.` : `Sent to ${customers(recipients)}.`,
          })
          requestId.current = crypto.randomUUID()
          setReviewing(false)
          setTitle('')
          setMessage('')
          setType('INFO')
          setCustomer(null)
          setTried(false)
        },
        onError: (err) => {
          // 409: this id already went out with other text. What's on screen now is a new message.
          if (auditError(err).status === 409) requestId.current = crypto.randomUUID()
        },
      }
    )
  }

  return (
    <Card>
      <CardHeader title="New notification" description="Customers see it in VeloxVerse, under the bell. No email or text message is sent." />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); review() }}>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-gray-700">Send to</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {([['USER', 'One customer', 'Search by name or email', User], ['ALL', 'All active customers', count === undefined ? (audience.isError ? 'Could not count them' : 'Counting…') : customers(count), Users]] as const).map(([key, label, hint, Icon]) => (
                <label key={key} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 focus-within:ring-2 focus-within:ring-indigo-100', to === key ? 'border-indigo-500 bg-indigo-50/50' : 'border-gray-200 hover:bg-gray-50')}>
                  <input type="radio" name="notify-to" className="sr-only" checked={to === key} onChange={() => setTo(key)} />
                  <Icon size={18} className={cn('mt-0.5 shrink-0', to === key ? 'text-indigo-600' : 'text-gray-400')} aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-medium text-gray-900">{label}</span>
                    <span className="block text-xs text-gray-500">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {to === 'USER' ? (
            <CustomerPicker value={customer} onChange={setCustomer} error={tried ? errors.customer : undefined} />
          ) : (
            <p className="text-xs text-gray-500">Staff, guests, and blocked or inactive accounts are left out.</p>
          )}
          <div>
            <label htmlFor="notify-type" className="mb-1.5 block text-sm font-medium text-gray-700">Type</label>
            <select id="notify-type" value={type} onChange={(e) => setType(e.target.value as VVNotificationType)} className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100">
              {TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </div>
          <Input id="notify-title" label="Title" maxLength={TITLE_MAX} value={title} error={tried ? errors.title : undefined} helperText={`${title.length}/${TITLE_MAX}`} onChange={(e) => setTitle(e.target.value)} />
          <div>
            <label htmlFor="notify-message" className="mb-1.5 block text-sm font-medium text-gray-700">Message</label>
            <textarea id="notify-message" rows={5} maxLength={MESSAGE_MAX} value={message} aria-invalid={tried && !!errors.message} onChange={(e) => setMessage(e.target.value)} className={cn('block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2', tried && errors.message ? 'border-red-400 focus:ring-red-200' : 'border-gray-300 focus:border-indigo-500 focus:ring-indigo-100')} />
            <p className={cn('mt-1.5 text-xs', tried && errors.message ? 'text-red-500' : 'text-gray-500')}>{tried && errors.message ? errors.message : `${message.length}/${MESSAGE_MAX}`}</p>
          </div>
          {to === 'ALL' && !everyoneReady && !audience.isLoading && (
            <p role="alert" className="text-sm text-red-600">
              {audience.isError ? auditErrorText(audience.error, 'Could not count your customers.') : 'There are no active customers to send this to.'}
            </p>
          )}
          <Button type="submit" disabled={!everyoneReady}>Review before sending</Button>
        </form>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Preview</p>
          <Preview title={title.trim()} message={message.trim()} type={type} />
        </div>
      </div>

      <Modal
        open={reviewing}
        onClose={() => !send.isPending && setReviewing(false)}
        title="Send this notification?"
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewing(false)} disabled={send.isPending}>Back to edit</Button>
            <Button onClick={confirm} loading={send.isPending} disabled={to === 'ALL' && !checked}>
              <Send size={15} /> {to === 'ALL' ? `Send to ${customers(count ?? 0)}` : 'Send'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            To: <span className="font-semibold text-gray-900">{to === 'ALL' ? `all active customers (${customers(count ?? 0)})` : customer ? `${userName(customer)} (${customer.email})` : ''}</span>
          </p>
          <Preview title={title.trim()} message={message.trim()} type={type} />
          <p className="flex items-start gap-2 text-sm text-amber-800"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> It arrives straight away and can&apos;t be taken back.</p>
          {to === 'ALL' && (
            <label className="flex items-start gap-2.5 text-sm text-gray-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              I have checked this message and want every active customer to get it.
            </label>
          )}
          {send.isError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {auditErrorText(send.error, 'Could not send.')}
              {auditError(send.error).status === 409 ? '' : ' You can safely try again: it will not be sent twice.'}
            </p>
          )}
        </div>
      </Modal>
    </Card>
  )
}

function SentList() {
  const [page, setPage] = useState(1)
  const sends = useVVNotificationSends(page)
  return (
    <Card>
      <CardHeader title="Sent by your team" description="What staff sent, to whom and when. Automatic booking updates are not listed." />
      {sends.isError ? (
        <AuditErrorState error={sends.error} onRetry={() => sends.refetch()} />
      ) : sends.isLoading || !sends.data ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : sends.data.sends.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <Bell className="h-7 w-7 text-gray-300" />
          <p className="text-sm text-gray-500">Nothing sent yet.</p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-gray-100">
            {sends.data.sends.map((s) => {
              const { icon: Icon, tint, label } = typeMeta(s.type)
              return (
                <li key={s.id} className="flex items-start gap-3 py-3.5">
                  <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', tint)} aria-label={label} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-words text-sm font-medium text-gray-900">{s.title}</p>
                      <Badge variant={s.audience === 'ALL' ? 'info' : 'neutral'}>{s.audience === 'ALL' ? `All customers · ${s.recipients.toLocaleString('en-AU')}` : 'One customer'}</Badge>
                    </div>
                    <p className="mt-0.5 whitespace-pre-line break-words text-sm text-gray-600">{s.message}</p>
                    <p className="mt-1 break-words text-xs text-gray-500">
                      {s.audience === 'USER' && `To ${s.customer ? s.customer.name || s.customer.email : 'a deleted account'} · `}
                      {formatAuditTime(s.createdAt)}
                      {s.sentByEmail && ` · by ${s.sentByEmail}`}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
          <Pagination page={page} pageSize={sends.data.pagination.limit} total={sends.data.pagination.total} onPageChange={setPage} />
        </>
      )}
    </Card>
  )
}

/** Write to one customer or to all of them, in VeloxVerse itself. Always previewed and confirmed before it goes out. */
export default function VVNotificationsPage() {
  useEffect(() => {
    document.title = 'Notifications'
  }, [])
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">Notifications</h1>
        <p className="mt-1 text-sm text-gray-500">Send a message to customers inside VeloxVerse.</p>
      </div>
      <Compose />
      <SentList />
    </div>
  )
}
