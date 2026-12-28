import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import api, { getApiError } from '../../lib/api'
import { formatLocalDate } from '../../lib/dates'
import { formatMoney } from './WeddingManagement'
import EmptyState from '../../components/ui/EmptyState'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import DateInput from '../../components/ui/DateInput'
import { useToast } from '../../components/ui/Toast'

const STATUSES = {
  considering: { label: 'Considering', className: 'bg-gray-100 text-gray-800' },
  visit_planned: { label: 'Visit planned', className: 'bg-amber-100 text-amber-900' },
  visited: { label: 'Visited', className: 'bg-blue-100 text-blue-900' },
  booked: { label: 'Booked', className: 'bg-green-100 text-green-900' },
  rejected: { label: 'Ruled out', className: 'bg-gray-100 text-gray-600' },
}
const ORDER = ['booked', 'visit_planned', 'visited', 'considering', 'rejected']
const EMPTY = {
  name: '', location: '', capacity: '', price: '', currency: 'CHF', status: 'considering',
  visit_date: '', contact: '', website: '', rating: '', notes: '',
}
const inputClass =
  'mt-1 w-full rounded-lg border border-gray-400 bg-white px-3 py-2 text-gray-900 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-200'

const toForm = (v) => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, v[k] ?? EMPTY[k]]))
const number = (v) => (v === '' || v === null ? null : Number(v))
const toPayload = (f) => ({
  ...f,
  capacity: f.capacity === '' ? null : Math.round(Number(f.capacity)),
  price: number(f.price),
  rating: number(f.rating),
  visit_date: f.visit_date || null,
})

function VenueForm({ initial, busy, onSave, onCancel }) {
  const [form, setForm] = useState(initial)
  const bind = (key) => ({ value: form[key], onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })) })
  const label = 'block text-sm font-medium text-gray-800'
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSave(toPayload(form))
      }}
      className="mb-6 rounded-lg bg-white p-6 shadow"
    >
      <h2 className="mb-4 text-xl font-semibold text-gray-900">{initial.name ? `Edit ${initial.name}` : 'Add a venue'}</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className={label}>Name<input className={inputClass} required autoFocus {...bind('name')} /></label>
        <label className={label}>Place<input className={inputClass} {...bind('location')} /></label>
        <label className={label}>
          Status
          <select className={inputClass} {...bind('status')}>
            {Object.entries(STATUSES).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          </select>
        </label>
        <label className={label}>Guests it holds<input className={inputClass} type="number" min="0" {...bind('capacity')} /></label>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <label className={label}>Price (rent or total)<input className={inputClass} type="number" min="0" step="any" {...bind('price')} /></label>
          <label className={label}>
            Currency
            <select className={inputClass} {...bind('currency')}>
              {['CHF', 'EUR', 'USD', 'GBP'].map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <label className={label}>
          Your rating
          <select className={inputClass} {...bind('rating')}>
            <option value="">Not rated</option>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} of 5</option>)}
          </select>
        </label>
        <label className={label}>
          Visit on
          <DateInput value={form.visit_date} showFormatHint={false} className="mt-1"
            onChange={(value) => setForm((f) => ({ ...f, visit_date: value }))} />
        </label>
        <label className={label}>Contact (name, phone, email)<input className={inputClass} {...bind('contact')} /></label>
        <label className={label}>Website<input className={inputClass} placeholder="www.example.com" {...bind('website')} /></label>
      </div>
      <label className={`${label} mt-4`}>
        Notes
        <textarea rows={3} className={inputClass} placeholder="Included services, rooms, rain plan, open questions" {...bind('notes')} />
      </label>
      <div className="mt-4 flex gap-3">
        <button disabled={busy} className="min-h-[44px] rounded-lg bg-gray-900 px-5 font-medium text-white hover:bg-gray-700 disabled:opacity-60">
          Save venue
        </button>
        <button type="button" onClick={onCancel} className="min-h-[44px] rounded-lg border border-gray-400 px-5 text-gray-800 hover:bg-gray-50">
          Cancel
        </button>
      </div>
    </form>
  )
}

function Rating({ value }) {
  if (!value) return <span className="text-gray-500">Not rated</span>
  return (
    <span className="inline-flex" role="img" aria-label={`${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`h-4 w-4 ${n <= value ? 'fill-amber-500 text-amber-500' : 'text-gray-300'}`} />
      ))}
    </span>
  )
}

/** The couple's own shortlist: collect, compare, decide. */
export default function VenuesPage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [editing, setEditing] = useState(null) // null | 'new' | venue
  const [removing, setRemoving] = useState(null)
  const { data: venues = [], isLoading, error } = useQuery({
    queryKey: ['venue-shortlist'],
    queryFn: () => api.get('/venues/shortlist').then((r) => r.data),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['venue-shortlist'] })
  const fail = (err) => toast.error(getApiError(err, 'That did not work. Please try again.'))

  const save = useMutation({
    mutationFn: (payload) =>
      editing === 'new' ? api.post('/venues/shortlist', payload) : api.put(`/venues/shortlist/${editing.id}`, payload),
    onSuccess: () => {
      refresh()
      setEditing(null)
      toast.success('Venue saved')
    },
    onError: fail,
  })
  const setStatus = useMutation({
    mutationFn: ({ venue, status }) => api.put(`/venues/shortlist/${venue.id}`, toPayload({ ...toForm(venue), status })),
    onSuccess: refresh,
    onError: fail,
  })
  const remove = useMutation({
    mutationFn: (id) => api.delete(`/venues/shortlist/${id}`),
    onSuccess: refresh,
    onError: fail,
  })

  const sorted = [...venues].sort(
    (a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (b.rating || 0) - (a.rating || 0)
  )

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Venues</h1>
          <p className="mt-1 text-gray-600">Collect the places you like, plan visits and compare them side by side.</p>
        </div>
        {editing === null && venues.length > 0 && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-gray-900 px-4 font-medium text-white hover:bg-gray-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add a venue
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {getApiError(error, 'Could not load your venues.')}
        </p>
      )}

      {editing !== null && (
        <VenueForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? EMPTY : toForm(editing)}
          busy={save.isPending}
          onSave={(payload) => save.mutate(payload)}
          onCancel={() => setEditing(null)}
        />
      )}

      {isLoading && <p className="text-gray-600">Loading …</p>}

      {!isLoading && !error && venues.length === 0 && editing === null && (
        <EmptyState
          icon={MapPin}
          title="No venues yet"
          description="Add the first place you have in mind. Price, capacity and your impression after the visit stay together here."
          actions={[{ label: 'Add a venue', onClick: () => setEditing('new'), icon: Plus }]}
        />
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sorted.map((v) => (
          <article key={v.id} className={`flex flex-col rounded-lg bg-white p-5 shadow ${v.status === 'rejected' ? 'opacity-70' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="min-w-0 break-words text-lg font-semibold text-gray-900">{v.name}</h2>
              <select
                aria-label={`Status of ${v.name}`}
                value={v.status}
                onChange={(e) => setStatus.mutate({ venue: v, status: e.target.value })}
                className={`rounded-full border-0 py-1.5 pl-3 pr-2 text-sm font-medium ${STATUSES[v.status]?.className || ''}`}
              >
                {Object.entries(STATUSES).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
              </select>
            </div>
            {v.location && <p className="text-sm text-gray-600">{v.location}</p>}
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm text-gray-900">
              <dt className="text-gray-600">Price</dt>
              <dd>{v.price != null ? formatMoney(v.price, v.currency || 'CHF') : 'Open'}</dd>
              <dt className="text-gray-600">Holds</dt>
              <dd>{v.capacity ? `${v.capacity} guests` : 'Open'}</dd>
              {v.capacity && v.price ? (
                <>
                  <dt className="text-gray-600">Per guest</dt>
                  <dd>{formatMoney(v.price / v.capacity, v.currency || 'CHF')} when full</dd>
                </>
              ) : null}
              <dt className="text-gray-600">Rating</dt>
              <dd><Rating value={v.rating} /></dd>
              {v.visit_date && (
                <>
                  <dt className="text-gray-600">Visit</dt>
                  <dd>{formatLocalDate(v.visit_date)}</dd>
                </>
              )}
              {v.contact && (
                <>
                  <dt className="text-gray-600">Contact</dt>
                  <dd className="break-words">{v.contact}</dd>
                </>
              )}
            </dl>
            {v.notes && <p className="mt-3 whitespace-pre-line break-words text-sm text-gray-700">{v.notes}</p>}
            <div className="mt-auto flex items-center gap-1 pt-4">
              {v.website && (
                <a href={v.website} target="_blank" rel="noopener noreferrer" className="mr-auto inline-flex min-h-[40px] items-center gap-1 text-sm text-rose-700 underline">
                  Website <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              <button type="button" onClick={() => setEditing(v)} aria-label={`Edit ${v.name}`} className="ml-auto rounded-lg p-2.5 text-gray-700 hover:bg-gray-100">
                <Pencil className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => setRemoving(v)} aria-label={`Remove ${v.name}`} className="rounded-lg p-2.5 text-gray-700 hover:bg-gray-100">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </article>
        ))}
      </div>

      <ConfirmDialog
        isOpen={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          remove.mutate(removing.id)
          setRemoving(null)
        }}
        title="Remove this venue?"
        message={removing ? `${removing.name} and your notes about it will be deleted.` : ''}
        confirmText="Remove"
      />
    </div>
  )
}
