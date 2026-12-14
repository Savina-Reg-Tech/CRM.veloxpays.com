import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, RefreshCw, Search, X } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Modal from '@/components/ui/Modal'
import Pagination from '@/components/ui/Pagination'
import Switch from '@/components/ui/Switch'
import { Table } from '@/components/ui/Table'
import { useDebounce } from '@/hooks/useDebounce'
import { auditErrorText } from '../audit'
import { useVVLoungeCatalogue, useVVLoungeCatalogueFacets } from '../hooks/useVVLounge'
import {
  CATALOGUE_SERVICE_LABEL,
  CATALOGUE_STATUS_LABEL,
  OPEN_STATUS,
  bookingBadges,
  cancellationNoticeLabel,
  catalogueFiltersFromSearch,
  cleanAirport,
  countLabel,
  hasCatalogueFilters,
  isHalfTypedAirport,
  locationLabel,
  supplierPriceLabel,
} from '../loungeCatalogue'
import { formatCentsIn, formatStamp } from '../loungeUtils'
import type { CatalogueVenue } from '../types'
import { vvLoungeService } from '../vvAdminService'
import ExportCsvButton from './reports/ExportCsvButton'

const PAGE_SIZE = 20
const FILTER_KEYS = ['q', 'service', 'country', 'airport', 'booking', 'status', 'open', 'page']

const selectClass =
  'h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100'

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        {children}
      </select>
    </label>
  )
}

/** Main text with a smaller grey line underneath. */
function TwoLines({ main, sub }: { main: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-gray-900">{main}</div>
      {sub && <div className="text-xs text-gray-500">{sub}</div>}
    </div>
  )
}

function BookingBadges({ venue }: { venue: CatalogueVenue }) {
  const badges = bookingBadges(venue.booking)
  if (!badges.length) return <span className="text-gray-400">—</span>
  return (
    <div className="flex flex-wrap gap-1">
      {badges.map((b) => (
        <Badge key={b} variant="info">{b}</Badge>
      ))}
    </div>
  )
}

const COLUMNS = [
  {
    key: 'venue',
    header: 'Venue',
    className: 'min-w-[200px]',
    render: (v: CatalogueVenue) => <TwoLines main={<span className="font-medium">{v.name}</span>} sub={v.venueId} />,
  },
  {
    key: 'location',
    header: 'Location',
    className: 'min-w-[200px]',
    render: (v: CatalogueVenue) => <TwoLines main={locationLabel(v)} sub={v.airportName} />,
  },
  {
    key: 'terminal',
    header: 'Terminal',
    render: (v: CatalogueVenue) => <TwoLines main={v.terminal ?? '—'} sub={v.area} />,
  },
  { key: 'booking', header: 'Booking', render: (v: CatalogueVenue) => <BookingBadges venue={v} /> },
  {
    key: 'openStatus',
    header: 'Open now',
    className: 'whitespace-nowrap',
    render: (v: CatalogueVenue) => <Badge variant={OPEN_STATUS[v.openStatus].variant}>{OPEN_STATUS[v.openStatus].label}</Badge>,
  },
  {
    key: 'supplierPrice',
    header: 'Supplier price',
    className: 'whitespace-nowrap',
    render: (v: CatalogueVenue) => supplierPriceLabel(v.supplierPrice),
  },
  {
    key: 'status',
    header: 'Status',
    className: 'whitespace-nowrap',
    render: (v: CatalogueVenue) => (
      <Badge variant={v.status === 'closed' ? 'danger' : 'success'}>{CATALOGUE_STATUS_LABEL[v.status]}</Badge>
    ),
  },
]

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-gray-900">{children}</dd>
    </div>
  )
}

function VenueModal({ venue, onClose }: { venue: CatalogueVenue; onClose: () => void }) {
  const { booking, supplierPrice } = venue
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      fullScreenOnMobile
      title={venue.name}
      description={`${CATALOGUE_SERVICE_LABEL[venue.type]} · ${venue.venueId} · ${locationLabel(venue)}`}
    >
      <div className="space-y-6">
        <section>
          <h3 className="text-sm font-semibold text-gray-900">Opening hours (local time)</h3>
          {venue.openingHours.length ? (
            <dl className="mt-2 divide-y divide-gray-100">
              {venue.openingHours.map(({ day, hours }) => (
                <div key={day} className="flex justify-between gap-4 py-1.5 text-sm">
                  <dt className="text-gray-500">{day}</dt>
                  <dd className="text-right text-gray-900">{hours}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-2 text-sm text-gray-500">Not known</p>
          )}
        </section>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Detail label="Time zone">{venue.timeZone ?? 'Not known'}</Detail>
          <Detail label="Minimum notice">{countLabel(booking.minNoticeHours, 'hour', 'hours')}</Detail>
          <Detail label="Max guests per booking">{countLabel(booking.maxGuestsPerBooking, 'guest', 'guests')}</Detail>
          <Detail label="Cancellation notice">{cancellationNoticeLabel(booking)}</Detail>
          <Detail label="Max stay">{countLabel(venue.maxStayMinutes, 'minute', 'minutes')}</Detail>
          {supplierPrice?.prebookingFeeCents != null && (
            <Detail label="Supplier prebooking fee">{formatCentsIn(supplierPrice.prebookingFeeCents, supplierPrice.currency)}</Detail>
          )}
        </dl>
        <dl className="space-y-4">
          <Detail label="Child policy">{venue.childPolicy ?? 'Not known'}</Detail>
          <Detail label="Directions">{venue.directions ?? 'Not known'}</Detail>
        </dl>
      </div>
    </Modal>
  )
}

/**
 * Every venue VeloxVerse offers (Lounge, Fast Track, Dining, Fitness): search, filter, export.
 * Read-only — VeloxVerse keeps the list in step with DragonPass by itself.
 */
export default function LoungeCatalogueTab() {
  // Filters live in the URL, so a filtered list can be bookmarked or shared.
  const [params, setParams] = useSearchParams()
  const filters = catalogueFiltersFromSearch(params)
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1)
  const [search, setSearch] = useState(params.get('q') ?? '')
  const typedSearch = search.trim()
  const debouncedSearch = useDebounce(typedSearch, 350)
  const [selected, setSelected] = useState<CatalogueVenue | null>(null)

  /** Any filter change goes back to page 1. */
  const update = useCallback(
    (patch: Record<string, string>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.delete('page')
          for (const [key, value] of Object.entries(patch)) {
            if (value) next.set(key, value)
            else next.delete(key)
          }
          return next
        },
        { replace: true }
      ),
    [setParams]
  )

  // Waits until typing settles, so "Clear filters" isn't undone by the previous debounced text.
  useEffect(() => {
    if (debouncedSearch === typedSearch && debouncedSearch !== filters.search) update({ q: debouncedSearch })
  }, [debouncedSearch, typedSearch, filters.search, update])

  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch } = useVVLoungeCatalogue({
    ...filters,
    page,
    limit: PAGE_SIZE,
  })
  const facets = useVVLoungeCatalogueFacets(filters.type)
  const countries = facets.data?.countries ?? []
  const total = data?.pagination.total ?? 0
  const totalPages = data?.pagination.totalPages ?? 1

  // The list can shrink under an open page ("Open now", an old link): go to the last page there is.
  useEffect(() => {
    if (data && !isPlaceholderData && page > totalPages) update({ page: totalPages > 1 ? String(totalPages) : '' })
  }, [data, isPlaceholderData, page, totalPages, update])

  const clearFilters = () => {
    setSearch('')
    update(Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])))
  }

  // The rows on screen are still the previous filters' rows until the new ones arrive.
  const settling = isLoading || isPlaceholderData || typedSearch !== filters.search

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            aria-label="Search venues"
            placeholder="Lounge, airport, city or country"
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
            className={`${selectClass} pl-9`}
          />
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <FilterSelect
            label="Service"
            value={filters.type}
            onChange={(type) => update({ service: type === 'LOUNGE' ? '' : type, booking: '' })}
          >
            {Object.entries(CATALOGUE_SERVICE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </FilterSelect>
          <FilterSelect label="Country" value={filters.country} onChange={(country) => update({ country })}>
            <option value="">All countries</option>
            {/* Chosen under another service, or the options haven't loaded: keep it visible. */}
            {filters.country && !countries.some((c) => c.code === filters.country) && (
              <option value={filters.country}>{filters.country}{facets.data ? ' (0)' : ''}</option>
            )}
            {countries.map((c) => (
              <option key={c.code} value={c.code}>{`${c.name} (${c.count.toLocaleString()})`}</option>
            ))}
          </FilterSelect>
          <Input
            label="Airport code"
            placeholder="e.g. LGW"
            value={filters.airport}
            onChange={(e) => update({ airport: cleanAirport(e.target.value) })}
            helperText={isHalfTypedAirport(filters.airport) ? 'Type all 3 characters' : undefined}
            className="h-10"
          />
          {filters.type === 'LOUNGE' && (
            <FilterSelect label="Booking" value={filters.booking} onChange={(booking) => update({ booking })}>
              <option value="">Any</option>
              <option value="prebook">Can be prebooked</option>
              <option value="walk_in_only">Walk-in only</option>
            </FilterSelect>
          )}
          <FilterSelect label="Status" value={filters.status} onChange={(status) => update({ status })}>
            <option value="">Any</option>
            <option value="available">{CATALOGUE_STATUS_LABEL.available}</option>
            <option value="closed">{CATALOGUE_STATUS_LABEL.closed}</option>
          </FilterSelect>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Switch checked={filters.openNow} onChange={(on) => update({ open: on ? '1' : '' })} label="Open now" />
          {(hasCatalogueFilters(filters) || typedSearch) && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-4 w-4" /> Clear filters
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-gray-500" aria-live="polite">
          {data && !isError && (
            <>
              <span className="font-medium text-gray-900">{countLabel(total, 'venue', 'venues')}</span>
              {data.lastSyncedAt && <> · Last updated {formatStamp(data.lastSyncedAt)}</>}
              {isFetching && <span className="text-gray-400"> · Updating…</span>}
            </>
          )}
        </div>
        <ExportCsvButton
          className="w-full sm:w-auto"
          disabled={settling || isError || total === 0}
          onExport={() => vvLoungeService.exportCatalogue(filters)}
        />
      </div>

      {isError ? (
        <Card>
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <AlertTriangle className="h-6 w-6 text-red-500" />
            <p className="max-w-md text-sm text-gray-700">
              {(error as { response?: { status?: number } }).response?.status === 404
                ? "The catalogue isn't available on VeloxVerse yet."
                : auditErrorText(error, 'Could not load the catalogue.')}
            </p>
            <Button
              variant="outline"
              size="sm"
              loading={isFetching}
              onClick={() => {
                void refetch()
                if (facets.isError) void facets.refetch()
              }}
            >
              <RefreshCw className="h-4 w-4" /> Retry
            </Button>
          </div>
        </Card>
      ) : (
        <Table
          columns={COLUMNS}
          data={data?.venues ?? []}
          keyField="venueId"
          loading={isLoading}
          emptyMessage="No venues match these filters"
          onRowClick={setSelected}
        />
      )}

      {!isError && total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          onPageChange={(p) => update({ page: p > 1 ? String(p) : '' })}
        />
      )}

      {selected && <VenueModal venue={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
