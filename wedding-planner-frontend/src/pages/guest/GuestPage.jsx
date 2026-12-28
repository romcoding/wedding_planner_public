import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, Check, ExternalLink, MapPin } from 'lucide-react'
import api from '../../lib/api'
import { formatLocalDate, parseLocalDate } from '../../lib/dates'
import { browserGuestLanguage, guestCopy, guestLocale, weddingIcs } from '../../lib/guestCopy'
import { coupleNames } from '../../lib/invitations'
import { publicSiteUrl } from '../../features/website/publicSite'
import GuestShell, { GuestNotice } from './GuestShell'

const input =
  'mt-1 w-full rounded-xl border border-[#CFC4B4] bg-white px-4 py-3 text-base text-[#2B2B28] focus:border-[#2D4A3E] focus:outline-none focus:ring-2 focus:ring-[#2D4A3E]/30'
const card = 'mt-6 rounded-2xl border border-[#E8DFD2] bg-white p-6'

function eventWhen(event, locale, weddingDate) {
  const d = new Date(event.start_time)
  if (!event.start_time || Number.isNaN(d.getTime())) return ''
  const sameDay = String(weddingDate || '').slice(0, 10) === String(event.start_time).slice(0, 10)
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
  return sameDay ? time : `${new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(d)}, ${time}`
}

function AnswerForm({ guest, t, onSaved }) {
  const household = guest.household
  const [coming, setComing] = useState(guest.rsvp_status === 'pending' ? null : guest.rsvp_status === 'confirmed')
  const [names, setNames] = useState(guest.attending_names.length ? guest.attending_names : household)
  const [form, setForm] = useState({
    dietary_restrictions: guest.dietary_restrictions,
    special_requests: guest.special_requests,
    music_wish: guest.music_wish,
    overnight_stay: guest.overnight_stay,
  })
  const [error, setError] = useState('')
  const field = (key) => ({
    value: form[key],
    maxLength: 500,
    onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })),
  })

  const save = useMutation({
    mutationFn: () =>
      api.put('/guests/update-rsvp', {
        rsvp_status: coming ? 'confirmed' : 'declined',
        attending_names: coming ? names : [],
        special_requests: form.special_requests,
        ...(coming
          ? {
              dietary_restrictions: form.dietary_restrictions,
              music_wish: form.music_wish,
              overnight_stay: form.overnight_stay,
            }
          : { overnight_stay: false }),
      }),
    onSuccess: onSaved,
    onError: () => setError(t.failed),
  })

  const submit = (e) => {
    e.preventDefault()
    if (coming && names.length === 0) return setError(t.pickOne)
    setError('')
    save.mutate()
  }

  return (
    <form onSubmit={submit} className={card}>
      <h2 className="text-center font-display text-2xl text-[#2D4A3E]">
        {household.length > 1 ? t.questionMany : t.question}
      </h2>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {[
          [true, t.yes],
          [false, t.no],
        ].map(([value, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={coming === value}
            onClick={() => setComing(value)}
            className={`min-h-[52px] rounded-xl border px-4 font-medium ${
              coming === value
                ? 'border-[#2D4A3E] bg-[#2D4A3E] text-white'
                : 'border-[#CFC4B4] bg-white text-[#2D4A3E] hover:bg-[#FAF6F0]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {coming !== null && (
        <div className="mt-6 space-y-5">
          {coming && household.length > 1 && (
            <fieldset>
              <legend className="font-medium">{t.who}</legend>
              {household.map((name) => (
                <label key={name} className="mt-2 flex min-h-[44px] items-center gap-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[#2D4A3E]"
                    checked={names.includes(name)}
                    onChange={() =>
                      setNames((list) => (list.includes(name) ? list.filter((n) => n !== name) : [...list, name]))
                    }
                  />
                  {name}
                </label>
              ))}
            </fieldset>
          )}
          {coming && (
            <>
              <label className="block font-medium">
                {t.diet}
                <input className={input} placeholder={t.dietHint} {...field('dietary_restrictions')} />
              </label>
              <label className="flex min-h-[44px] items-center gap-3 font-medium">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[#2D4A3E]"
                  checked={form.overnight_stay}
                  onChange={(e) => setForm((f) => ({ ...f, overnight_stay: e.target.checked }))}
                />
                {household.length > 1 ? t.overnight : t.overnightOne}
              </label>
              <label className="block font-medium">
                {t.song}
                <input className={input} {...field('music_wish')} />
              </label>
            </>
          )}
          <label className="block font-medium">
            {t.note}
            <textarea rows={3} className={input} {...field('special_requests')} />
          </label>
          {error && <p role="alert" className="text-[#9B2C2C]">{error}</p>}
          <button
            type="submit"
            disabled={save.isPending}
            className="min-h-[52px] w-full rounded-xl bg-[#2D4A3E] px-6 font-semibold text-white hover:bg-[#223a30] disabled:opacity-60"
          >
            {save.isPending ? t.saving : t.send}
          </button>
        </div>
      )}
    </form>
  )
}

/** The page behind a guest's personal invitation link. */
export default function GuestPage() {
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['guest-page'],
    queryFn: () => api.get('/guest-auth/page').then((r) => r.data),
  })
  const [picked, setPicked] = useState(null)
  const [editing, setEditing] = useState(false)
  const language = picked || data?.guest?.language || browserGuestLanguage()
  const t = guestCopy(language)
  const locale = guestLocale(language)
  const couple = coupleNames(data?.wedding)

  useEffect(() => {
    if (couple) document.title = couple
  }, [couple])

  if (!data) {
    return (
      <GuestShell language={language}>
        {isLoading ? (
          <p role="status" className="mt-24 text-center text-[#5B574F]">{t.loading}</p>
        ) : (
          <GuestNotice title={t.invalidTitle} body={t.invalidBody} />
        )}
      </GuestShell>
    )
  }

  const { guest, wedding, events, website_slug: slug } = data
  const answered = guest.rsvp_status !== 'pending'
  const isComing = guest.rsvp_status === 'confirmed'
  const greeting = guest.household.map((n) => n.split(' ')[0]).slice(0, 4).join(', ')
  const websiteUrl = slug ? publicSiteUrl(slug) : ''

  const downloadIcs = () => {
    const ics = weddingIcs({ title: couple, date: wedding.wedding_date, location: wedding.location, url: websiteUrl })
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'wedding.ics'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <GuestShell language={language} onLanguage={setPicked}>
      <header className="pt-6 text-center">
        <p className="text-[#5B574F]">{t.hello(greeting)}</p>
        <p className="mt-6 text-[#8A5F38]">{t.marrying}</p>
        <h1 className="mt-1 font-display text-4xl leading-tight text-[#2D4A3E] sm:text-5xl">{couple}</h1>
        {parseLocalDate(wedding.wedding_date) && (
          <p className="mt-4 text-lg">
            {formatLocalDate(wedding.wedding_date, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        )}
        {wedding.location && (
          <p className="mt-1 inline-flex items-center gap-1.5 text-[#5B574F]">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            {wedding.location}
          </p>
        )}
      </header>

      {answered && !editing ? (
        <section className={`${card} text-center`}>
          <h2 className="font-display text-2xl text-[#2D4A3E]">{isComing ? t.thanksYes : t.thanksNo}</h2>
          {isComing && guest.attending_names.length > 0 && (
            <p className="mt-3 inline-flex items-center gap-2">
              <Check className="h-4 w-4 text-[#2D4A3E]" aria-hidden="true" />
              {t.coming}: {guest.attending_names.join(', ')}
            </p>
          )}
          <p className="mt-3 text-sm text-[#5B574F]">{t.saved}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {isComing && parseLocalDate(wedding.wedding_date) && (
              <button
                type="button"
                onClick={downloadIcs}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2D4A3E] px-5 font-medium text-white"
              >
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                {t.calendar}
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="min-h-[44px] rounded-xl border border-[#2D4A3E] px-5 font-medium text-[#2D4A3E]"
            >
              {t.change}
            </button>
          </div>
        </section>
      ) : (
        <AnswerForm
          guest={guest}
          t={t}
          onSaved={async () => {
            await queryClient.invalidateQueries({ queryKey: ['guest-page'] })
            setEditing(false)
          }}
        />
      )}

      {events.length > 0 && (
        <section className={card}>
          <h2 className="font-display text-2xl text-[#2D4A3E]">{t.programme}</h2>
          <ul className="mt-4 divide-y divide-[#EFE7DB]">
            {events.map((e) => (
              <li key={e.id} className="grid grid-cols-[minmax(5rem,auto)_1fr] gap-4 py-3">
                <span className="font-medium text-[#8A5F38]">{eventWhen(e, locale, wedding.wedding_date)}</span>
                <span>
                  <span className="font-medium">{e.name}</span>
                  {e.location && <span className="block text-sm text-[#5B574F]">{e.location}</span>}
                  {e.description && <span className="block whitespace-pre-line text-sm text-[#5B574F]">{e.description}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {websiteUrl && (
        <p className="mt-6 text-center">
          <a href={websiteUrl} className="inline-flex min-h-[44px] items-center gap-2 font-medium text-[#2D4A3E] underline">
            {t.website}
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </p>
      )}
    </GuestShell>
  )
}
