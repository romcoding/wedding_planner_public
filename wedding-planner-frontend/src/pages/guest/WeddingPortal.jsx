import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { MapPin } from 'lucide-react'
import api from '../../lib/api'
import { formatLocalDate, parseLocalDate } from '../../lib/dates'
import { browserGuestLanguage, guestCopy, guestLocale } from '../../lib/guestCopy'
import { coupleNames } from '../../lib/invitations'
import { publicSiteUrl } from '../../features/website/publicSite'
import GuestShell, { GuestNotice } from './GuestShell'

/** Short public address of a wedding (/w/:slug): names, date, place and the way on. */
export default function WeddingPortal() {
  const { slug } = useParams()
  const [wedding, setWedding] = useState(null)
  const [failed, setFailed] = useState(false)
  const [language, setLanguage] = useState(browserGuestLanguage)
  const t = guestCopy(language)

  useEffect(() => {
    api
      .get(`/weddings/by-slug/${encodeURIComponent(slug)}`)
      .then((res) => setWedding(res.data))
      .catch(() => setFailed(true))
  }, [slug])

  if (!wedding) {
    return (
      <GuestShell language={language}>
        {failed ? (
          <GuestNotice title={t.invalidTitle} body={t.invalidBody} />
        ) : (
          <p role="status" className="mt-24 text-center text-[#5B574F]">{t.loading}</p>
        )}
      </GuestShell>
    )
  }

  const date = parseLocalDate(wedding.wedding_date)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = date ? Math.round((date - today) / 86400000) : null

  return (
    <GuestShell language={language} onLanguage={setLanguage}>
      <header className="pt-12 text-center">
        <p className="text-[#8A5F38]">{t.marrying}</p>
        <h1 className="mt-2 font-display text-4xl leading-tight text-[#2D4A3E] sm:text-5xl">{coupleNames(wedding)}</h1>
        {date && (
          <p className="mt-4 text-lg">
            {formatLocalDate(wedding.wedding_date, guestLocale(language), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        )}
        {wedding.location && (
          <p className="mt-1 inline-flex items-center gap-1.5 text-[#5B574F]">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            {wedding.location}
          </p>
        )}
        {days !== null && days >= 0 && (
          <p className="mt-4 font-medium text-[#8A5F38]">{days === 0 ? t.today : t.daysToGo(days)}</p>
        )}
      </header>
      <div className="mt-8 rounded-2xl border border-[#E8DFD2] bg-white p-6 text-center">
        <p className="leading-relaxed text-[#5B574F]">{t.portalBody}</p>
        {wedding.website_slug && (
          <a
            href={publicSiteUrl(wedding.website_slug)}
            className="mt-5 inline-flex min-h-[48px] items-center rounded-xl bg-[#2D4A3E] px-6 font-medium text-white"
          >
            {t.website}
          </a>
        )}
      </div>
    </GuestShell>
  )
}
