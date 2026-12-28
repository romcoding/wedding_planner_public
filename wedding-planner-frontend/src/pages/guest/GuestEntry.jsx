import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useGuestAuth } from '../../contexts/GuestAuthContext'
import { browserGuestLanguage, guestCopy } from '../../lib/guestCopy'
import api from '../../lib/api'
import { ROUTES } from '../../lib/routes'
import GuestShell, { GuestNotice } from './GuestShell'

// Personal invitation link: exchange the token for a guest session, then show the page.
export default function GuestEntry() {
  const { token } = useParams()
  const navigate = useNavigate()
  const { loginWithToken } = useGuestAuth()
  const [failed, setFailed] = useState(false)
  const [language, setLanguage] = useState(browserGuestLanguage)
  const t = guestCopy(language)

  useEffect(() => {
    let cancelled = false
    api
      .post(`/guests/token/${encodeURIComponent(token)}/auth`)
      .then(({ data }) => {
        if (cancelled) return
        loginWithToken(data.access_token, data.guest)
        navigate(ROUTES.GUEST_INFO, { replace: true })
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  return (
    <GuestShell language={language} onLanguage={failed ? setLanguage : undefined}>
      {failed ? (
        <GuestNotice title={t.invalidTitle} body={t.invalidBody} />
      ) : (
        <p role="status" className="mt-24 text-center text-[#5B574F]">{t.loading}</p>
      )}
    </GuestShell>
  )
}
