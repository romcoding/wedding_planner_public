import { useState } from 'react'
import { browserGuestLanguage, guestCopy } from '../../lib/guestCopy'
import GuestShell, { GuestNotice } from './GuestShell'

// Shown when a guest opens the guest area without their personal link.
export default function GuestLogin() {
  const [language, setLanguage] = useState(browserGuestLanguage)
  const t = guestCopy(language)
  return (
    <GuestShell language={language} onLanguage={setLanguage}>
      <GuestNotice title={t.linkOnlyTitle} body={t.linkOnlyBody} />
    </GuestShell>
  )
}
