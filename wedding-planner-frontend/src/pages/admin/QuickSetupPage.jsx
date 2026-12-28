import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Calendar, ListChecks } from 'lucide-react'
import api, { getApiError } from '../../lib/api'
import { useWedding } from '../../contexts/WeddingContext'
import DateInput from '../../components/ui/DateInput'
import { toIsoDateInputValue } from '../../utils/locale'

const inputClass =
  'mt-1 w-full rounded-lg border border-gray-400 bg-white px-3 py-2 text-gray-900 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-200'

/** Fills an empty planner with a first set of tasks and a draft of the day. */
export default function QuickSetupPage() {
  const { wedding, planMeets, refreshWedding } = useWedding()
  const queryClient = useQueryClient()
  const [date, setDate] = useState('')
  const [location, setLocation] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const withTimeline = planMeets('premium')

  useEffect(() => {
    if (!wedding) return
    setDate(toIsoDateInputValue(wedding.wedding_date))
    setLocation(wedding.location || '')
  }, [wedding])

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post('/onboarding/quick-setup', { wedding_date: date, wedding_location: location })
      setResult(data)
      queryClient.invalidateQueries()
      refreshWedding()
    } catch (err) {
      setError(getApiError(err, 'That did not work. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold text-gray-900">Quick Setup</h1>
      <p className="mt-1 text-gray-600">Start with a first plan instead of an empty page. You can change or delete everything later.</p>

      <form onSubmit={submit} className="mt-6 rounded-lg bg-white p-6 shadow">
        <ul className="space-y-3 text-gray-800">
          <li className="flex gap-3">
            <ListChecks className="mt-0.5 h-5 w-5 flex-shrink-0 text-rose-600" aria-hidden="true" />
            <span><strong>Five first tasks</strong> with due dates counted back from your wedding day</span>
          </li>
          {withTimeline && (
            <li className="flex gap-3">
              <Calendar className="mt-0.5 h-5 w-5 flex-shrink-0 text-rose-600" aria-hidden="true" />
              <span><strong>A draft timeline</strong> from arrival to party. Guests see an entry only after you mark it as public.</span>
            </li>
          )}
        </ul>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-gray-800">
            Wedding date
            <DateInput value={date} onChange={setDate} required showFormatHint={false} className="mt-1" />
          </label>
          <label className="block text-sm font-medium text-gray-800">
            Place
            <input className={inputClass} value={location} onChange={(e) => setLocation(e.target.value)} />
          </label>
        </div>
        <p className="mt-3 text-sm text-gray-600">If you already have tasks or timeline entries, they stay as they are and none are added.</p>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        <button disabled={busy} className="mt-5 min-h-[44px] rounded-lg bg-gray-900 px-5 font-medium text-white hover:bg-gray-700 disabled:opacity-60">
          {busy ? 'Creating …' : 'Create my first plan'}
        </button>
      </form>

      {result && (
        <div role="status" className="mt-6 rounded-lg border border-green-200 bg-green-50 p-5 text-green-900">
          {result.tasks.created + result.events.created > 0
            ? `Done: ${result.tasks.created} tasks${result.events.created ? ` and ${result.events.created} timeline entries` : ''} added.`
            : 'You already have a plan, so nothing was added.'}{' '}
          <Link to="/admin/tasks" className="font-medium underline">Open tasks</Link>
        </div>
      )}
    </div>
  )
}
