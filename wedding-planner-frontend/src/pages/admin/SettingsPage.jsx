import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../contexts/AuthContext'
import { useWedding } from '../../contexts/WeddingContext'
import { useToast } from '../../components/ui/Toast'
import DateInput from '../../components/ui/DateInput'
import { toIsoDateInputValue } from '../../utils/locale'
import { coupleNames } from '../../lib/invitations'
import { CONTACT_EMAIL } from '../LegalPages'

const input =
  'mt-1 w-full rounded-lg border border-gray-400 bg-white px-3 py-2 text-gray-900 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-200'
const primary =
  'min-h-[44px] rounded-lg bg-gray-900 px-5 font-medium text-white hover:bg-gray-700 disabled:opacity-60'

function Field({ label, hint, children }) {
  return (
    <label className="block text-sm font-medium text-gray-800">
      {label}
      {children}
      {hint && <span className="mt-1 block font-normal text-gray-600">{hint}</span>}
    </label>
  )
}

function Section({ title, children, onSubmit }) {
  const Tag = onSubmit ? 'form' : 'section'
  return (
    <Tag onSubmit={onSubmit} className="mb-6 rounded-lg bg-white p-6 shadow">
      <h2 className="mb-4 text-xl font-semibold text-gray-900">{title}</h2>
      {children}
    </Tag>
  )
}

export default function SettingsPage() {
  const { user, updateProfile } = useAuth()
  const { wedding, updateWedding } = useWedding()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [details, setDetails] = useState(null)
  const [account, setAccount] = useState({ email: '', password: '', current: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const isPlanner = user?.role === 'planner'

  useEffect(() => {
    if (!wedding) return
    setDetails({
      partner_one_name: wedding.partner_one_name || '',
      partner_two_name: wedding.partner_two_name || '',
      wedding_date: toIsoDateInputValue(wedding.wedding_date),
      location: wedding.location || '',
    })
  }, [wedding])

  useEffect(() => {
    if (user?.email) setAccount((a) => ({ ...a, email: user.email }))
  }, [user?.email])

  const set = (key) => (e) => setDetails((d) => ({ ...d, [key]: e.target.value }))
  const setAcc = (key) => (e) => setAccount((a) => ({ ...a, [key]: e.target.value }))

  const saveDetails = async (e) => {
    e.preventDefault()
    setBusy('details')
    const res = await updateWedding(details)
    setBusy('')
    if (!res.success) return toast.error(res.error)
    queryClient.invalidateQueries()
    toast.success('Wedding details saved')
  }

  const saveAccount = async (e) => {
    e.preventDefault()
    setError('')
    const payload = { current_password: account.current }
    if (account.email.trim().toLowerCase() !== user.email.toLowerCase()) payload.email = account.email.trim()
    if (account.password) payload.password = account.password
    if (!payload.email && !payload.password) return setError('Nothing to change yet.')
    setBusy('account')
    const res = await updateProfile(payload)
    setBusy('')
    if (!res.success) return setError([res.error, ...(res.errors || [])].join('. '))
    setAccount({ email: res.pendingEmail ? user.email : account.email, password: '', current: '' })
    toast.success(
      res.pendingEmail
        ? `We sent a link to ${res.pendingEmail}. Your current address stays active until you open it.`
        : 'Password changed',
      8000
    )
  }

  const deletion = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Please delete my account')}&body=${encodeURIComponent(
    `Please delete my account (${user?.email}) and the wedding of ${coupleNames(wedding)} with all its data.`
  )}`

  return (
    <div className="max-w-2xl">
      <h1 className="mb-6 text-3xl font-bold text-gray-900">Settings</h1>

      {details && !isPlanner && (
        <Section title="Your wedding" onSubmit={saveDetails}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First partner">
              <input className={input} required value={details.partner_one_name} onChange={set('partner_one_name')} />
            </Field>
            <Field label="Second partner">
              <input className={input} required value={details.partner_two_name} onChange={set('partner_two_name')} />
            </Field>
            <Field label="Wedding date">
              <DateInput value={details.wedding_date} showFormatHint={false}
                onChange={(value) => setDetails((d) => ({ ...d, wedding_date: value }))} />
            </Field>
            <Field label="Place">
              <input className={input} value={details.location} onChange={set('location')} />
            </Field>
          </div>
          <p className="my-4 text-sm text-gray-600">These details appear in invitations and on each guest’s page.</p>
          <button className={primary} disabled={busy === 'details'}>Save details</button>
        </Section>
      )}

      <Section title="Sign-in" onSubmit={saveAccount}>
        <div className="grid gap-4">
          <Field label="Email">
            <input className={input} type="email" required autoComplete="email" value={account.email} onChange={setAcc('email')} />
          </Field>
          <Field label="New password" hint="Leave empty to keep your password.">
            <input className={input} type="password" autoComplete="new-password" value={account.password} onChange={setAcc('password')} />
          </Field>
          <Field label="Current password" hint="Needed to confirm either change.">
            <input className={input} type="password" required autoComplete="current-password" value={account.current} onChange={setAcc('current')} />
          </Field>
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        <button className={`${primary} mt-4`} disabled={busy === 'account'}>Save sign-in</button>
      </Section>

      <Section title="Your data">
        <p className="text-gray-700">
          You can download your guest list as a spreadsheet file under{' '}
          <Link to="/admin/guests" className="text-rose-700 underline">Guest Management</Link>.
        </p>
        <p className="mt-3 text-gray-700">
          To delete your account and everything in it,{' '}
          <a href={deletion} className="text-rose-700 underline">send us an email</a>. Read more in our{' '}
          <Link to="/privacy" className="text-rose-700 underline">privacy notice</Link>.
        </p>
      </Section>
    </div>
  )
}
