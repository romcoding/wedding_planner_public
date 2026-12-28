import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import api from '../../../lib/api'
import GuestPage from '../GuestPage'

vi.mock('../../../lib/api', () => ({ default: { get: vi.fn(), put: vi.fn() } }))

const page = (guest = {}) => ({
  guest: {
    first_name: 'Mia', language: 'de', household: ['Mia Keller', 'Ben Keller'], rsvp_status: 'pending',
    attending_names: [], overnight_stay: false, dietary_restrictions: '', special_requests: '', music_wish: '', ...guest,
  },
  wedding: { partner_one_name: 'Anna', partner_two_name: 'Luca', wedding_date: '2027-06-19', location: 'Zürich' },
  events: [{ id: 'e1', name: 'Trauung', start_time: '2027-06-19T14:00', location: 'Kirche' }],
  website_slug: null,
})

function show(data) {
  api.get.mockResolvedValue({ data })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <GuestPage />
    </QueryClientProvider>
  )
}

describe('GuestPage', () => {
  afterEach(() => vi.clearAllMocks())

  it('shows this wedding in the guest language and sends who is coming', async () => {
    api.put.mockResolvedValue({ data: {} })
    show(page())
    expect(await screen.findByRole('heading', { name: 'Anna & Luca' })).toBeInTheDocument()
    expect(screen.getByText('Trauung')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ja, gerne' }))
    fireEvent.click(screen.getByLabelText('Ben Keller'))
    fireEvent.click(screen.getByRole('button', { name: 'Antwort senden' }))
    await waitFor(() => expect(api.put).toHaveBeenCalled())
    expect(api.put.mock.calls[0][1]).toMatchObject({ rsvp_status: 'confirmed', attending_names: ['Mia Keller'] })
  })

  it('does not send a yes without any person', async () => {
    show(page({ household: ['Mia Keller', 'Ben Keller'] }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, gerne' }))
    fireEvent.click(screen.getByLabelText('Mia Keller'))
    fireEvent.click(screen.getByLabelText('Ben Keller'))
    fireEvent.click(screen.getByRole('button', { name: 'Antwort senden' }))
    expect(screen.getByRole('alert')).toHaveTextContent('mindestens eine Person')
    expect(api.put).not.toHaveBeenCalled()
  })

  it('lets a guest who answered change the answer', async () => {
    show(page({ rsvp_status: 'confirmed', attending_names: ['Mia Keller'] }))
    fireEvent.click(await screen.findByRole('button', { name: 'Antwort ändern' }))
    expect(screen.getByLabelText('Ben Keller')).not.toBeChecked()
  })
})
