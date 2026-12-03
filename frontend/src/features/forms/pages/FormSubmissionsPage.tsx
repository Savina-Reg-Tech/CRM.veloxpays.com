import { useState, Fragment } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Download } from 'lucide-react'
import { useFormSubmissions, useForm } from '../hooks/useForms'
import { formApi } from '../formService'
import { SubmissionDataView } from '../utils/submissionDisplay'
import { API_BASE_URL } from '@/lib/apiConfig'

const STATUS_COLORS = {
  NEW:       'bg-blue-100 text-blue-700',
  REVIEW:    'bg-amber-100 text-amber-700',
  SPAM:      'bg-red-100 text-red-700',
  CONVERTED: 'bg-emerald-100 text-emerald-700',
}

function SpamScoreBar({ score }: { score: number }) {
  const pct = Math.min(score, 100)
  const color = score >= 61 ? 'bg-red-500' : score >= 31 ? 'bg-amber-400' : 'bg-emerald-500'
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-500">{score}</span>
    </div>
  )
}

export default function FormSubmissionsPage() {
  const { id } = useParams<{ id: string }>()
  const formId = parseInt(id!, 10)
  const navigate = useNavigate()
  const [page, setPage] = useState(0)
  const [statusFilter, setStatusFilter] = useState('')
  const [expanded, setExpanded] = useState<number | null>(null)
  const PAGE_SIZE = 20

  const { data: form } = useForm(formId)
  const { data, isLoading } = useFormSubmissions(formId, { limit: PAGE_SIZE, offset: page * PAGE_SIZE, status: statusFilter || undefined })

  const submissions = data?.items ?? []
  const total = data?.total ?? 0

  const handleExport = () => {
    const params = new URLSearchParams()
    if (statusFilter) params.set('status', statusFilter)
    const url = `${API_BASE_URL}/forms/${formId}/submissions/export${params.toString() ? `?${params}` : ''}`
    window.open(url, '_blank')
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => navigate('/dashboard/forms')} className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100">
          <ArrowLeft size={18} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-gray-900">Submissions</h2>
          <p className="text-sm text-gray-500">{form?.name ?? '—'}</p>
        </div>
        {/* Filter + Export */}
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(0) }}
            className="text-sm border border-gray-200 rounded-xl px-3 py-1.5 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="NEW">Normal</option>
            <option value="REVIEW">Review</option>
            <option value="SPAM">Spam</option>
            <option value="CONVERTED">Converted</option>
          </select>
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 text-sm border border-gray-200 text-gray-600 hover:border-indigo-300 hover:text-indigo-600 px-3 py-1.5 rounded-xl transition-colors"
            title="Export CSV"
          >
            <Download size={14} /> Export CSV
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 overflow-x-auto">
        {isLoading ? (
          <div className="p-10 text-center text-gray-400 text-sm">Loading…</div>
        ) : submissions.length === 0 ? (
          <div className="p-12 text-center text-gray-400 text-sm">No submissions found.</div>
        ) : (
          <table className="block w-full text-sm md:table">
            <thead className="hidden md:table-header-group bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Email</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Spam Score</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Time Taken</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Submitted</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="block md:table-row-group divide-y divide-gray-100">
              {submissions.map((sub) => (
                <Fragment key={sub.id}>
                  <tr className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 md:table-row md:p-0 hover:bg-gray-50">
                    <td className="block md:table-cell md:px-5 md:py-3 text-gray-700 basis-full min-w-0 break-all">{sub.email ?? '—'}</td>
                    <td className="block md:table-cell md:px-5 md:py-3 ">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_COLORS[sub.status] ?? ''}`}>
                        {sub.status}
                      </span>
                    </td>
                    <td className="block md:table-cell md:px-5 md:py-3 before:mr-1.5 before:text-xs before:font-normal before:text-gray-400 before:content-['Spam_score'] md:before:content-none flex items-center md:table-cell"><SpamScoreBar score={sub.spam_score} /></td>
                    <td className="block md:table-cell md:px-5 md:py-3 text-gray-500 before:mr-1.5 before:text-xs before:font-normal before:text-gray-400 before:content-['Time'] md:before:content-none">
                      {sub.time_taken_seconds != null ? `${Number(sub.time_taken_seconds).toFixed(1)}s` : '—'}
                    </td>
                    <td className="block md:table-cell md:px-5 md:py-3 text-gray-400 text-xs basis-full">{new Date(sub.created_at).toLocaleString()}</td>
                    <td className="block md:table-cell md:px-5 md:py-3 text-right ml-auto md:ml-0">
                      <button
                        onClick={() => setExpanded(expanded === sub.id ? null : sub.id)}
                        className="text-xs text-indigo-600 hover:text-indigo-700"
                      >
                        {expanded === sub.id ? 'Hide' : 'View data'}
                      </button>
                    </td>
                  </tr>
                  {expanded === sub.id && (
                    <tr className="block md:table-row">
                      <td colSpan={6} className="block md:table-cell md:px-5 md:pb-4 bg-gray-50 px-4 pb-4 min-w-0 [overflow-wrap:anywhere]">
                        {sub.vv_pass_status && (
                          <p className="pt-3 text-xs text-gray-400">
                            VeloxVerse pass: {sub.vv_pass_status.replace('_', ' ')}
                            {sub.vv_pass_country && <> · {sub.vv_pass_country}</>}
                          </p>
                        )}
                        <SubmissionDataView
                          data={sub.submission_data}
                          formJson={form?.form_json}
                          fileUrl={(fieldId) => formApi.submissionFileUrl(formId, sub.id, fieldId)}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}

        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100">
            <p className="text-xs text-gray-500">{total} total</p>
            <div className="flex gap-2">
              <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 text-xs rounded-lg border border-gray-200 disabled:opacity-40">Previous</button>
              <button disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 text-xs rounded-lg border border-gray-200 disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
