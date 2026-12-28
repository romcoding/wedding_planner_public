import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCircle, Copy, Mail, Send, Users } from 'lucide-react'
import api, { getApiError } from '../../lib/api'
import { useToast } from '../../components/ui/Toast'
import { useWedding } from '../../contexts/WeddingContext'
import EmptyState from '../../components/ui/EmptyState'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { formatLocaleDate } from '../../utils/locale'
import { MESSAGE_LANGUAGES, chunk, defaultMessage, fillMessage, parseDbDate, preselect } from '../../lib/invitations'

const BATCH = 25 // server limit per request

const REASONS = {
  no_email: 'no email address',
  already_answered: 'already answered',
  not_found: 'no longer on the list',
  not_delivered: 'the email could not be sent',
}

const STATUS = {
  pending: { label: 'No answer yet', className: 'bg-amber-100 text-amber-800' },
  confirmed: { label: 'Coming', className: 'bg-green-100 text-green-800' },
  declined: { label: 'Not coming', className: 'bg-gray-100 text-gray-700' },
}

export default function InvitationsPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { wedding } = useWedding()
  const { data: guests = [], isLoading, error } = useQuery({
    queryKey: ['invitations'],
    queryFn: () => api.get('/invitations').then((r) => r.data),
  })

  const [kind, setKind] = useState('invitation')
  const [language, setLanguage] = useState('de')
  const [selected, setSelected] = useState(null) // null = follow the suggestion
  const [edited, setEdited] = useState({}) // `${kind}-${language}` -> {subject, message}
  const [confirming, setConfirming] = useState(false)
  const [progress, setProgress] = useState(null)
  const [result, setResult] = useState(null)

  const suggested = useMemo(() => preselect(guests, kind), [guests, kind])
  const chosen = selected || suggested
  const key = `${kind}-${language}`
  const draft = edited[key] || defaultMessage(kind, language, wedding)
  const setDraft = (patch) => setEdited((prev) => ({ ...prev, [key]: { ...draft, ...patch } }))

  const withoutEmail = guests.filter((g) => !g.email)
  const sample = guests.find((g) => chosen.has(g.guest_id)) || guests[0]

  const toggle = (id) => {
    const next = new Set(chosen)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  const changeKind = (next) => {
    setKind(next)
    setSelected(null)
    setResult(null)
  }

  const copyLink = async (g) => {
    try {
      await navigator.clipboard.writeText(g.rsvp_link)
      toast.success(`Link for ${g.name} copied`)
    } catch {
      toast.error('Copying did not work. Open Guest Management to see the link.')
    }
  }

  const send = async () => {
    setConfirming(false)
    setResult(null)
    const ids = guests.filter((g) => chosen.has(g.guest_id)).map((g) => g.guest_id)
    const total = { sent: [], skipped: [], failed: [] }
    try {
      for (const part of chunk(ids, BATCH)) {
        setProgress({ done: total.sent.length + total.skipped.length + total.failed.length, of: ids.length })
        const { data } = await api.post('/invitations/send', {
          kind,
          guest_ids: part,
          subject: draft.subject,
          message: draft.message,
          button_label: MESSAGE_LANGUAGES[language].button,
        })
        total.sent.push(...data.sent)
        total.skipped.push(...data.skipped)
        total.failed.push(...data.failed)
      }
    } catch (err) {
      toast.error(getApiError(err, 'Sending stopped. The guests listed as sent did get their email.'))
    } finally {
      setProgress(null)
      setResult(total)
      setSelected(null)
      queryClient.invalidateQueries({ queryKey: ['invitations'] })
    }
  }

  const nameOf = (id) => guests.find((g) => g.guest_id === id)?.name || 'Guest'

  if (isLoading) return <div className="p-6">Loading invitations…</div>
  if (error) return <div className="p-6 text-red-700">{getApiError(error, 'Could not load invitations')}</div>

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900">Invitations &amp; Reminders</h1>
        <p className="text-gray-600 mt-1">
          Every guest gets a personal link to answer. Replies to the email go straight to you.
        </p>
      </div>

      {guests.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Add your guests first"
          description="Once your guest list is in place, you can invite everyone from here in one go."
          actions={[{ label: 'Go to Guest Management', onClick: () => navigate('/admin/guests') }]}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mb-6" role="tablist" aria-label="What to send">
            {[
              { id: 'invitation', label: 'Invitation', icon: Mail },
              { id: 'reminder', label: 'Reminder', icon: Bell },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={kind === t.id}
                onClick={() => changeKind(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium border ${
                  kind === t.id ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                }`}
              >
                <t.icon className="w-4 h-4" aria-hidden="true" />
                {t.label}
              </button>
            ))}
          </div>

          {result && (
            <div className="mb-6 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900" role="status">
              <p className="font-medium flex items-center gap-2">
                <CheckCircle className="w-4 h-4" aria-hidden="true" />
                {result.sent.length} {result.sent.length === 1 ? 'email' : 'emails'} sent.
              </p>
              {[...result.failed, ...result.skipped].length > 0 && (
                <ul className="mt-2 list-disc pl-5 space-y-1">
                  {[...result.failed, ...result.skipped].map((s) => (
                    <li key={s.guest_id}>{nameOf(s.guest_id)}: {REASONS[s.reason] || s.reason}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-6 items-start">
            <section className="bg-white rounded-lg shadow p-5" aria-label="Guests">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="font-semibold text-gray-900">Who gets it ({chosen.size})</h2>
                <div className="flex gap-3 text-sm">
                  <button type="button" className="text-blue-600 hover:underline" onClick={() => setSelected(null)}>
                    {kind === 'reminder' ? 'All without an answer' : 'Not invited yet'}
                  </button>
                  <button type="button" className="text-blue-600 hover:underline" onClick={() => setSelected(new Set())}>
                    None
                  </button>
                </div>
              </div>
              <ul className="divide-y divide-gray-100 max-h-[28rem] overflow-y-auto">
                {guests.map((g) => {
                  const s = STATUS[g.rsvp_status] || STATUS.pending
                  const blocked = !g.email || (kind === 'reminder' && g.rsvp_status !== 'pending')
                  return (
                    <li key={g.guest_id} className="py-2.5 flex items-start gap-3">
                      <input
                        id={`g-${g.guest_id}`}
                        type="checkbox"
                        className="mt-1 h-4 w-4"
                        checked={chosen.has(g.guest_id)}
                        disabled={blocked}
                        onChange={() => toggle(g.guest_id)}
                      />
                      <label htmlFor={`g-${g.guest_id}`} className="flex-1 min-w-0">
                        <span className="block font-medium text-gray-900 truncate">{g.name}</span>
                        <span className="block text-xs text-gray-500 truncate">
                          {g.email || 'No email address: send the link another way'}
                        </span>
                        <span className="block text-xs text-gray-500">
                          {g.invited_at ? `Invited ${formatLocaleDate(parseDbDate(g.invited_at))}` : 'Not invited by email yet'}
                          {g.reminders_sent ? ` · reminded ${g.reminders_sent}×` : ''}
                        </span>
                      </label>
                      <div className="flex flex-col items-end gap-1.5">
                        <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${s.className}`}>{s.label}</span>
                        <button
                          type="button"
                          onClick={() => copyLink(g)}
                          className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                          aria-label={`Copy personal link for ${g.name}`}
                        >
                          <Copy className="w-3 h-3" aria-hidden="true" /> Copy link
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
              {withoutEmail.length > 0 && (
                <p className="mt-3 text-xs text-gray-500">
                  {withoutEmail.length} {withoutEmail.length === 1 ? 'guest has' : 'guests have'} no email address. Copy the
                  link and send it by WhatsApp, or print the QR code from Guest Management.
                </p>
              )}
            </section>

            <section className="bg-white rounded-lg shadow p-5 space-y-4" aria-label="Message">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-gray-900">Your message</h2>
                <label className="text-sm text-gray-700">
                  <span className="sr-only">Language</span>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="px-2 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-900"
                  >
                    {Object.entries(MESSAGE_LANGUAGES).map(([id, l]) => (
                      <option key={id} value={id}>{l.label}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div>
                <label htmlFor="inv-subject" className="block text-sm font-medium text-gray-700 mb-1">Subject</label>
                <input
                  id="inv-subject"
                  value={draft.subject}
                  maxLength={200}
                  onChange={(e) => setDraft({ subject: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-900"
                />
              </div>
              <div>
                <label htmlFor="inv-message" className="block text-sm font-medium text-gray-700 mb-1">Text</label>
                <textarea
                  id="inv-message"
                  rows={9}
                  maxLength={5000}
                  value={draft.message}
                  onChange={(e) => setDraft({ message: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-900"
                />
                <p className="text-xs text-gray-500 mt-1">
                  {'{guest_name}'} becomes the first name. The answer button is added automatically.
                </p>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500 mb-2">Preview for {sample?.name}</p>
                <p className="font-medium text-gray-900">{fillMessage(draft.subject, sample)}</p>
                <p className="mt-2 text-sm text-gray-800 whitespace-pre-wrap">{fillMessage(draft.message, sample)}</p>
                <span className="mt-3 inline-block rounded-lg px-4 py-2 text-sm font-medium text-white" style={{ background: '#2D4A3E' }}>
                  {MESSAGE_LANGUAGES[language].button}
                </span>
              </div>
              <button
                type="button"
                disabled={!!progress || chosen.size === 0 || !draft.subject.trim() || !draft.message.trim()}
                onClick={() => setConfirming(true)}
                className="w-full inline-flex items-center justify-center gap-2 bg-blue-600 text-white px-4 py-3 rounded-lg hover:bg-blue-700 disabled:opacity-50 font-medium"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                {progress ? `Sending… ${progress.done} of ${progress.of}` : `Send to ${chosen.size} ${chosen.size === 1 ? 'guest' : 'guests'}`}
              </button>
            </section>
          </div>
        </>
      )}

      <ConfirmDialog
        isOpen={confirming}
        title={`Send this ${kind} to ${chosen.size} ${chosen.size === 1 ? 'guest' : 'guests'}?`}
        message="The emails go out right away and cannot be taken back."
        confirmText="Send now"
        variant="info"
        onConfirm={send}
        onClose={() => setConfirming(false)}
      />
    </div>
  )
}
