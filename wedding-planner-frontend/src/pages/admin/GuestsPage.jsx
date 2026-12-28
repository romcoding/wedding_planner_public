import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api, { getApiError } from '../../lib/api'
import { useLimitUpgrade } from '../../hooks/useLimitUpgrade'
import { CheckCircle, XCircle, Clock, Search, Filter, PlusCircle, Copy, QrCode, Mail, Link as LinkIcon, Download, Upload, Users } from 'lucide-react'
import { useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useToast } from '../../components/ui/Toast'
import EmptyState from '../../components/ui/EmptyState'
import { browserGuestLanguage } from '../../lib/guestCopy'
import { formatLocaleDate } from '../../utils/locale'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^[+\d][\d\s().-]{5,}$/

function validateGuestForm({ email, phone }) {
  const errors = {}
  if (email?.trim() && !EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address (e.g. anna@example.com).'
  }
  if (phone && !PHONE_PATTERN.test(phone.trim())) {
    errors.phone = 'Enter a valid phone number — digits, spaces, +, ( ) or - only.'
  }
  return errors
}

// Most couples here invite in the language they use themselves.
const defaultGuestLanguage = browserGuestLanguage()

export default function GuestsPage() {
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [selectedGuest, setSelectedGuest] = useState(null)
  const [showQRCode, setShowQRCode] = useState(null)
  const [viewGuest, setViewGuest] = useState(null)
  const queryClient = useQueryClient()
  const toast = useToast()
  const [inviteType, setInviteType] = useState('individual') // individual | couple | group
  const [groupSize, setGroupSize] = useState(3)
  const [inviteeNames, setInviteeNames] = useState([''])

  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    number_of_guests: 1,
    rsvp_status: 'pending',
    language: defaultGuestLanguage,
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [importStatus, setImportStatus] = useState(null) // { created, errors[], skipped_duplicates[], not_imported[], limit }
  const { handleLimitError, limitModal } = useLimitUpgrade()
  const fileInputRef = useRef(null)

  const { data: guests, isLoading } = useQuery({
    queryKey: ['guests'],
    queryFn: async () => {
      const response = await api.get('/guests')
      return response.data
    },
  })

  const createGuestMutation = useMutation({
    mutationFn: async (data) => {
      const response = await api.post('/guests', data)
      return response.data
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries(['guests'])
      setShowForm(false)
      setFormData({
        first_name: '',
        last_name: '',
        email: '',
        phone: '',
        number_of_guests: 1,
        rsvp_status: 'pending',
        language: defaultGuestLanguage,
      })
      // Show the QR code for the newly created guest
      if (data.guest) {
        // Add rsvp_link to guest object if it's in the response
        const guestWithLink = {
          ...data.guest,
          rsvp_link: data.rsvp_link || data.guest.rsvp_link
        }
        setSelectedGuest(guestWithLink)
        setShowQRCode(data.guest.id)
      }
    },
    onError: (err) => {
      console.error('Create guest failed:', err)
      if (handleLimitError(err)) return
      const msg = getApiError(err, err?.message || 'Failed to create guest')
      toast.error(msg)
    },
  })

  const updateGuestMutation = useMutation({
    mutationFn: async ({ id, data }) => {
      const response = await api.put(`/guests/${id}`, data)
      return response.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['guests'])
    },
  })

  const deleteGuestMutation = useMutation({
    mutationFn: async (id) => {
      await api.delete(`/guests/${id}`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['guests'])
    },
  })

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text)
    toast.success('Link copied')
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const errors = validateGuestForm(formData)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }
    setFieldErrors({})
    // Everyone besides the main guest (whose name is the entry itself).
    const others = inviteType === 'individual' ? [] : inviteeNames.slice(1).map((n) => n.trim()).filter(Boolean)
    if (editingId) {
      const details = { ...formData }
      delete details.rsvp_status
      const before = guests.find((g) => g.id === editingId)
      // Only touch the head count when the people changed; an answer may have set it.
      if (JSON.stringify(before?.invitee_names || []) === JSON.stringify(others)) delete details.number_of_guests
      return updateGuestMutation.mutate(
        { id: editingId, data: { ...details, invitee_names: others } },
        {
          onSuccess: () => {
            setShowForm(false)
            toast.success('Guest saved')
          },
          onError: (err) => toast.error(getApiError(err, 'Could not save this guest')),
        }
      )
    }
    createGuestMutation.mutate({ ...formData, invitee_names: others.length ? others : undefined })
  }

  const startEdit = (guest) => {
    const others = guest.invitee_names || []
    setEditingId(guest.id)
    setInviteType(others.length === 0 ? 'individual' : others.length === 1 ? 'couple' : 'group')
    setGroupSize(Math.max(3, others.length + 1))
    setInviteeNames(['', ...others])
    setFormData({
      first_name: guest.first_name || '',
      last_name: guest.last_name || '',
      email: guest.email || '',
      phone: guest.phone || '',
      number_of_guests: others.length + 1,
      rsvp_status: guest.rsvp_status,
      language: guest.language || defaultGuestLanguage,
    })
    setFieldErrors({})
    setViewGuest(null)
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleFieldBlur = () => {
    setFieldErrors(validateGuestForm(formData))
  }

  const handleExportCsv = async () => {
    try {
      const response = await api.get('/guests/export', { responseType: 'blob' })
      const url = window.URL.createObjectURL(new Blob([response.data], { type: 'text/csv' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'guests.csv'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (err) {
      const msg = getApiError(err, err?.message || 'Failed to export guests')
      toast.error(msg)
    }
  }

  const handleImportCsv = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    setImportStatus(null)
    try {
      const text = await file.text()
      const response = await api.post('/guests/import', text, {
        headers: { 'Content-Type': 'text/csv' },
      })
      setImportStatus(response.data)
      queryClient.invalidateQueries(['guests'])
    } catch (err) {
      if (handleLimitError(err)) return
      const msg = getApiError(err, err?.message || 'Failed to import CSV')
      toast.error(msg)
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  if (isLoading) {
    return <div className="text-center py-12">Loading guests...</div>
  }

  const filteredGuests = guests?.filter((guest) => {
    const matchesSearch = 
      guest.first_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      guest.last_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      guest.email?.toLowerCase().includes(searchTerm.toLowerCase())
    
    const matchesStatus = statusFilter === 'all' || guest.rsvp_status === statusFilter
    
    return matchesSearch && matchesStatus
  }) || []

  const getStatusBadge = (status) => {
    const styles = {
      confirmed: 'bg-green-100 text-green-800 border-green-200',
      pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
      declined: 'bg-red-100 text-red-800 border-red-200',
    }
    
    const icons = {
      confirmed: <CheckCircle className="w-4 h-4" />,
      pending: <Clock className="w-4 h-4" />,
      declined: <XCircle className="w-4 h-4" />,
    }

    return (
      <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium border ${styles[status] || styles.pending}`}>
        {icons[status] || icons.pending}
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    )
  }

  const yesNo = (val) => {
    if (val === true) return 'Yes'
    if (val === false) return 'No'
    return 'Not specified'
  }

  const stopRowClick = (e) => e.stopPropagation()

  return (
    <div>
      <div className="flex flex-wrap justify-between items-start gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Guest Management</h1>
          <p className="text-gray-600 mt-1">Create guests and manage RSVPs</p>
        </div>
        <div className="flex gap-3 items-center flex-wrap">
          <div className="text-sm text-gray-500">
            Total: {guests?.length || 0} guests
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleImportCsv}
            className="hidden"
            aria-label="Upload guest list CSV"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 bg-white text-gray-700 border border-gray-300 px-4 py-2 rounded-lg hover:bg-gray-50"
            aria-label="Import guests from a CSV file"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            Import CSV
          </button>
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-2 bg-white text-gray-700 border border-gray-300 px-4 py-2 rounded-lg hover:bg-gray-50"
            aria-label="Export guests to CSV"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Export CSV
          </button>
          <button
            onClick={() => {
              setEditingId(null)
              setInviteType('individual')
              setGroupSize(3)
              setInviteeNames([''])
              setFormData({
                first_name: '',
                last_name: '',
                email: '',
                phone: '',
                number_of_guests: 1,
                rsvp_status: 'pending',
                language: defaultGuestLanguage,
              })
              setFieldErrors({})
              setShowForm(true)
            }}
            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
          >
            <PlusCircle className="w-5 h-5" aria-hidden="true" />
            Add Guest
          </button>
        </div>
      </div>

      {/* Create Guest Form */}
      {showForm && (
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">{editingId ? 'Edit guest' : 'Add a guest'}</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  First Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.first_name}
                  onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Last Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.last_name}
                  onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Email <span className="font-normal text-gray-500">(needed to send the invitation from here)</span>
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => {
                    setFormData({ ...formData, email: e.target.value })
                    if (fieldErrors.email) {
                      setFieldErrors({ ...fieldErrors, email: undefined })
                    }
                  }}
                  onBlur={handleFieldBlur}
                  aria-invalid={!!fieldErrors.email}
                  aria-describedby={fieldErrors.email ? 'guest-email-error' : undefined}
                  className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    fieldErrors.email ? 'border-red-500' : 'border-gray-300'
                  }`}
                />
                {fieldErrors.email && (
                  <p id="guest-email-error" className="text-xs text-red-600 mt-1" role="alert">
                    {fieldErrors.email}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Phone
                </label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => {
                    setFormData({ ...formData, phone: e.target.value })
                    if (fieldErrors.phone) {
                      setFieldErrors({ ...fieldErrors, phone: undefined })
                    }
                  }}
                  onBlur={handleFieldBlur}
                  aria-invalid={!!fieldErrors.phone}
                  aria-describedby={fieldErrors.phone ? 'guest-phone-error' : undefined}
                  className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    fieldErrors.phone ? 'border-red-500' : 'border-gray-300'
                  }`}
                />
                {fieldErrors.phone && (
                  <p id="guest-phone-error" className="text-xs text-red-600 mt-1" role="alert">
                    {fieldErrors.phone}
                  </p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Invite Type
                </label>
                <select
                  value={inviteType}
                  onChange={(e) => {
                    const next = e.target.value
                    setInviteType(next)
                    if (next === 'individual') {
                      setFormData({ ...formData, number_of_guests: 1 })
                      setInviteeNames([''])
                      return
                    }
                    if (next === 'couple') {
                      setFormData({ ...formData, number_of_guests: 2 })
                      setInviteeNames((prev) => {
                        const nextNames = [...prev]
                        while (nextNames.length < 2) nextNames.push('')
                        return nextNames.slice(0, 2)
                      })
                      return
                    }
                    // group
                    const nextSize = Math.max(3, Number(groupSize || 3))
                    setGroupSize(nextSize)
                    setFormData({ ...formData, number_of_guests: nextSize })
                    setInviteeNames((prev) => {
                      const nextNames = [...prev]
                      while (nextNames.length < nextSize) nextNames.push('')
                      return nextNames.slice(0, nextSize)
                    })
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-900"
                >
                  <option value="individual">Individual (1)</option>
                  <option value="couple">Couple (2)</option>
                  <option value="group">Group (3+)</option>
                </select>
                <p className="text-xs text-gray-500 mt-1">
                  Couple is exactly 2. Anything above 2 is treated as a group.
                </p>
                {inviteType === 'group' && (
                  <div className="mt-2">
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Group size
                    </label>
                    <input
                      type="number"
                      min="3"
                      value={groupSize}
                      onChange={(e) => {
                        const nextSize = Math.max(3, parseInt(e.target.value) || 3)
                        setGroupSize(nextSize)
                        setFormData({ ...formData, number_of_guests: nextSize })
                        setInviteeNames((prev) => {
                          const nextNames = [...prev]
                          while (nextNames.length < nextSize) nextNames.push('')
                          return nextNames.slice(0, nextSize)
                        })
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-900"
                    />
                  </div>
                )}
              </div>
              {inviteType !== 'individual' && (
                <fieldset className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                  <legend className="sr-only">Who else is on this invitation</legend>
                  <p className="text-sm font-semibold text-gray-900">Who else is on this invitation?</p>
                  <p className="text-xs text-gray-600 mb-3">
                    With the names, they can tell you who of them is coming, and each gets a seat.
                  </p>
                  <div className="space-y-2">
                    {inviteeNames.slice(1).map((name, i) => (
                      <input
                        key={i}
                        type="text"
                        required={i === 0}
                        value={name}
                        aria-label={`Name of person ${i + 2}`}
                        placeholder={`Person ${i + 2}`}
                        onChange={(e) => {
                          const v = e.target.value
                          setInviteeNames((prev) => prev.map((p, n) => (n === i + 1 ? v : p)))
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-900 placeholder:text-gray-500"
                      />
                    ))}
                  </div>
                </fieldset>
              )}
              {!editingId && <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Initial RSVP Status
                </label>
                <select
                  value={formData.rsvp_status}
                  onChange={(e) => setFormData({ ...formData, rsvp_status: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="declined">Declined</option>
                </select>
              </div>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Preferred Language
              </label>
              <select
                value={formData.language}
                onChange={(e) => setFormData({ ...formData, language: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="en">English</option>
                <option value="de">Deutsch (German)</option>
                <option value="fr">Français (French)</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
              >
                {editingId ? 'Save' : 'Add guest'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false)
                  setInviteType('individual')
                  setGroupSize(3)
                  setInviteeNames([''])
                  setFormData({
                    first_name: '',
                    last_name: '',
                    email: '',
                    phone: '',
                    number_of_guests: 1,
                    rsvp_status: 'pending',
                    language: defaultGuestLanguage,
                  })
                }}
                className="bg-gray-200 text-gray-900 px-4 py-2 rounded-lg hover:bg-gray-300 font-medium"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR Code Modal */}
      {showQRCode && selectedGuest && (
        <div className="fixed inset-0 bg-gray-200 bg-opacity-75 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-8 max-w-md w-full mx-4">
            <h3 className="text-2xl font-bold mb-4">RSVP Link & QR Code</h3>
            <p className="text-gray-600 mb-4">
              Share this link with <strong>{selectedGuest.first_name} {selectedGuest.last_name}</strong>
            </p>
            <div className="bg-gray-50 p-4 rounded-lg mb-4">
              <div className="flex items-center gap-2 mb-2">
                <LinkIcon className="w-4 h-4 text-gray-500" />
                <span className="text-sm font-medium text-gray-700">RSVP Link:</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={selectedGuest.rsvp_link || 'Generating link...'}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded text-sm"
                />
                <button
                  onClick={() => copyToClipboard(selectedGuest.rsvp_link)}
                  className="p-2 bg-blue-600 text-white rounded hover:bg-blue-700"
                  title="Copy link"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>
            {selectedGuest.rsvp_link && (
              <div className="flex justify-center mb-4">
                <div className="bg-white p-4 rounded-lg border-2 border-gray-200">
                  <QRCodeSVG value={selectedGuest.rsvp_link} size={200} />
                </div>
              </div>
            )}
            <p className="text-sm text-gray-500 text-center mb-4">
              Scan this QR code or share the link above
            </p>
            <div className="flex gap-2">
              {selectedGuest.email && <button
                onClick={() => {
                  if (selectedGuest.email) {
                    window.location.href = `mailto:${selectedGuest.email}?subject=Your Wedding RSVP&body=Hi ${selectedGuest.first_name},%0D%0A%0D%0APlease use this link to RSVP: ${selectedGuest.rsvp_link}`
                  }
                }}
                className="flex-1 flex items-center justify-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
              >
                <Mail className="w-4 h-4" />
                Email Link
              </button>}
              <button
                onClick={() => {
                  setShowQRCode(null)
                  setSelectedGuest(null)
                }}
                className="flex-1 bg-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-400"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {limitModal}

      {importStatus && (
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900" role="status">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-medium">
                Imported {importStatus.created} guest{importStatus.created === 1 ? '' : 's'} from CSV.
              </p>
              {importStatus.skipped_duplicates?.length > 0 && (
                <p className="mt-2">
                  Skipped {importStatus.skipped_duplicates.length} row{importStatus.skipped_duplicates.length === 1 ? '' : 's'} for
                  guests who are already on the list (rows {importStatus.skipped_duplicates.slice(0, 10).map((d) => d.row).join(', ')}
                  {importStatus.skipped_duplicates.length > 10 ? '…' : ''}).
                </p>
              )}
              {importStatus.not_imported?.length > 0 && (
                <p className="mt-2 font-medium text-amber-800">
                  Your plan allows {importStatus.limit} guest entries (households), so {importStatus.not_imported.length} row
                  {importStatus.not_imported.length === 1 ? ' was' : 's were'} not imported (rows{' '}
                  {importStatus.not_imported.slice(0, 10).map((d) => d.row).join(', ')}
                  {importStatus.not_imported.length > 10 ? '…' : ''}). Upgrade to import the rest.
                </p>
              )}
              {importStatus.errors?.length > 0 && (
                <ul className="mt-2 space-y-1 list-disc pl-5">
                  {importStatus.errors.slice(0, 5).map((err) => (
                    <li key={err.row}>Row {err.row}: {err.error}</li>
                  ))}
                  {importStatus.errors.length > 5 && (
                    <li>… and {importStatus.errors.length - 5} more rows skipped.</li>
                  )}
                </ul>
              )}
            </div>
            <button
              type="button"
              onClick={() => setImportStatus(null)}
              className="text-blue-700 hover:text-blue-900 text-xs font-medium"
              aria-label="Dismiss CSV import status"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-lg shadow p-4 mb-6">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search by name or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search guests by name or email"
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" aria-hidden="true" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter guests by RSVP status"
              className="pl-10 pr-8 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 appearance-none bg-white"
            >
              <option value="all">All Status</option>
              <option value="confirmed">Confirmed</option>
              <option value="pending">Pending</option>
              <option value="declined">Declined</option>
            </select>
          </div>
        </div>
      </div>

      {(!guests || guests.length === 0) ? (
        <EmptyState
          icon={Users}
          title="No guests on the list yet"
          description="Add guests one at a time, or import a CSV file with the columns first_name and last_name (email is optional). Each guest receives a unique RSVP link and QR code."
          actions={[
            {
              label: 'Add Guest',
              icon: PlusCircle,
              onClick: () => {
                setEditingId(null)
                setInviteType('individual')
                setGroupSize(3)
                setInviteeNames([''])
                setFieldErrors({})
                setShowForm(true)
              },
            },
            {
              label: 'Import CSV',
              icon: Upload,
              onClick: () => fileInputRef.current?.click(),
              variant: 'secondary',
            },
          ]}
        />
      ) : null}

      {/* Guests Table */}
      {guests && guests.length > 0 && (
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Guest
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Contact
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  RSVP Status
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Attendance
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Guests
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  RSVP Link
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredGuests.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-6 py-12 text-center text-gray-500">
                    No guest matches your search.
                  </td>
                </tr>
              ) : (
                filteredGuests.map((guest) => (
                  <tr
                    key={guest.id}
                    className="hover:bg-gray-50"
                  >
                    <td
                      className="px-6 py-4 whitespace-nowrap cursor-pointer"
                      onClick={() => setViewGuest(guest)}
                      title="Click to view guest details"
                    >
                      <div className="text-sm font-medium text-gray-900">
                        {guest.first_name} {guest.last_name}
                      </div>
                      <div className="text-xs text-gray-500">
                        Registered: {formatLocaleDate(guest.registered_at)}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{guest.email}</div>
                      {guest.phone && (
                        <div className="text-xs text-gray-500">{guest.phone}</div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getStatusBadge(guest.rsvp_status)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {guest.attendance_type ? (
                        <span className="capitalize">{guest.attendance_type}</span>
                      ) : (
                        <span className="text-gray-400">Not specified</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <select
                          onClick={stopRowClick}
                          value={
                            (guest.number_of_guests || 1) === 1
                              ? 'individual'
                              : (guest.number_of_guests || 1) === 2
                                ? 'couple'
                                : 'group'
                          }
                          onChange={(e) => {
                            e.stopPropagation()
                            const next = e.target.value
                            if (next === 'individual') {
                              updateGuestMutation.mutate({ id: guest.id, data: { number_of_guests: 1 } })
                              return
                            }
                            if (next === 'couple') {
                              updateGuestMutation.mutate({ id: guest.id, data: { number_of_guests: 2 } })
                              return
                            }
                            // group
                            updateGuestMutation.mutate({
                              id: guest.id,
                              data: { number_of_guests: Math.max(3, guest.number_of_guests || 3) },
                            })
                          }}
                          className="text-sm border border-gray-300 rounded px-2 py-1 focus:ring-2 focus:ring-blue-500 bg-white text-gray-900"
                          title="Invite type"
                        >
                          <option value="individual">Individual</option>
                          <option value="couple">Couple</option>
                          <option value="group">Group</option>
                        </select>
                        {(guest.number_of_guests || 1) > 2 && (
                          <input
                            type="number"
                            min="3"
                            value={guest.number_of_guests || 3}
                            onChange={(e) =>
                              updateGuestMutation.mutate({
                                id: guest.id,
                                data: { number_of_guests: Math.max(3, parseInt(e.target.value) || 3) },
                              })
                            }
                            onClick={stopRowClick}
                            className="w-20 text-sm border border-gray-300 rounded px-2 py-1 focus:ring-2 focus:ring-blue-500 bg-white text-gray-900"
                            title="Group size"
                          />
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedGuest(guest)
                            setShowQRCode(guest.id)
                          }}
                          className="p-1 text-blue-600 hover:text-blue-800"
                          title="Show QR Code"
                        >
                          <QrCode className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            if (guest.rsvp_link) {
                              copyToClipboard(guest.rsvp_link)
                            } else {
                              toast.error('RSVP link is not available. Please refresh the page.')
                            }
                          }}
                          className="p-1 text-gray-600 hover:text-gray-800 disabled:opacity-50"
                          title="Copy Link"
                          disabled={!guest.rsvp_link}
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      <div className="flex gap-2">
                        <select
                          onClick={stopRowClick}
                          value={guest.rsvp_status}
                          onChange={(e) => updateGuestMutation.mutate({
                            id: guest.id,
                            data: { rsvp_status: e.target.value }
                          })}
                          className="text-xs border border-gray-300 rounded px-2 py-1 focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="pending">Pending</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="declined">Declined</option>
                        </select>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            startEdit(guest)
                          }}
                          className="text-blue-700 hover:text-blue-900 text-xs"
                        >
                          Edit
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            if (window.confirm('Are you sure you want to delete this guest?')) {
                              deleteGuestMutation.mutate(guest.id)
                            }
                          }}
                          className="text-red-600 hover:text-red-900 text-xs"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Guest Details Modal */}
      {viewGuest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onMouseDown={() => setViewGuest(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white shadow-xl border border-gray-200"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 p-6 border-b border-gray-100">
              <div>
                <h3 className="text-xl font-bold text-gray-900">
                  {viewGuest.first_name} {viewGuest.last_name}
                </h3>
                <p className="text-sm text-gray-600">
                  Status: <span className="font-medium text-gray-900">{viewGuest.rsvp_status}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewGuest(null)}
                className="px-3 py-2 rounded-lg bg-gray-100 text-gray-900 hover:bg-gray-200 text-sm font-medium"
              >
                Close
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-gray-200 p-4">
                  <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Contact</div>
                  <div className="mt-2 text-sm text-gray-900">{viewGuest.email || '—'}</div>
                  <div className="mt-1 text-sm text-gray-700">{viewGuest.phone || '—'}</div>
                </div>
                <div className="rounded-xl border border-gray-200 p-4">
                  <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Invitation</div>
                  <div className="mt-2 text-sm text-gray-900">
                    Guests on invite: <span className="font-medium">{viewGuest.number_of_guests || 1}</span>
                  </div>
                  <div className="mt-1 text-sm text-gray-700">
                    Language: <span className="uppercase">{viewGuest.language || '—'}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 p-4">
                <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Invitee names</div>
                <div className="mt-2 text-sm text-gray-900">
                  {(viewGuest.invitee_names && viewGuest.invitee_names.length > 0)
                    ? viewGuest.invitee_names.join(', ')
                    : '—'}
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 p-4">
                <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Who is coming</div>
                <div className="mt-2 text-sm text-gray-900">
                  {(viewGuest.attending_names && viewGuest.attending_names.length > 0)
                    ? viewGuest.attending_names.join(', ')
                    : '—'}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-gray-200 p-4">
                  <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Overnight stay</div>
                  <div className="mt-2 text-sm text-gray-900">{yesNo(viewGuest.overnight_stay)}</div>
                </div>
                <div className="rounded-xl border border-gray-200 p-4">
                  <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Song request</div>
                  <div className="mt-2 text-sm text-gray-900">{viewGuest.music_wish?.trim() || '—'}</div>
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 p-4">
                <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Dietary restrictions</div>
                <div className="mt-2 text-sm text-gray-900 whitespace-pre-wrap">
                  {viewGuest.dietary_restrictions?.trim() ? viewGuest.dietary_restrictions : '—'}
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 p-4">
                <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Notes / special requests</div>
                <div className="mt-2 text-sm text-gray-900 whitespace-pre-wrap">
                  {viewGuest.special_requests?.trim() ? viewGuest.special_requests : '—'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
        <div className="bg-white rounded-lg shadow p-6">
          <div className="text-sm text-gray-600 mb-1">Confirmed</div>
          <div className="text-3xl font-bold text-green-600">
            {guests?.filter(g => g.rsvp_status === 'confirmed').length || 0}
          </div>
        </div>
        <div className="bg-white rounded-lg shadow p-6">
          <div className="text-sm text-gray-600 mb-1">Pending</div>
          <div className="text-3xl font-bold text-yellow-600">
            {guests?.filter(g => g.rsvp_status === 'pending').length || 0}
          </div>
        </div>
        <div className="bg-white rounded-lg shadow p-6">
          <div className="text-sm text-gray-600 mb-1">Total Attendance</div>
          <div className="text-3xl font-bold text-gray-900">
            {guests?.filter(g => g.rsvp_status === 'confirmed').reduce((sum, g) => sum + (g.number_of_guests || 1), 0) || 0}
          </div>
        </div>
      </div>
    </div>
  )
}
