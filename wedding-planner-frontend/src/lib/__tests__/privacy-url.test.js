import { describe, it, expect } from 'vitest'
import { sanitizePath, sanitizeUrl, scrubProps } from '../privacy-url'
import { scrubSentryEvent, scrubBreadcrumb } from '../telemetry'

describe('sanitizePath', () => {
  it('masks guest RSVP tokens', () => {
    expect(sanitizePath('/guest/rsvp/abc123')).toBe('/guest/rsvp/:id')
    expect(sanitizePath('/rsvp/abc123')).toBe('/rsvp/:id')
  })

  it('masks wedding slugs and API token routes', () => {
    expect(sanitizePath('/w/anna-and-ben')).toBe('/w/:id')
    expect(sanitizePath('/api/guest-auth/token/xyz/auth')).toBe('/api/guest-auth/token/:id/auth')
    expect(sanitizePath('/api/invitations/track/open/t0k')).toBe('/api/invitations/track/open/:id')
    expect(sanitizePath('/api/public/rsvp/anna-and-ben')).toBe('/api/public/rsvp/:id')
  })

  it('drops query strings and hashes', () => {
    expect(sanitizePath('/reset-password?token=secret')).toBe('/reset-password')
    expect(sanitizePath('/verify-email#token=secret')).toBe('/verify-email')
  })

  it('leaves ordinary paths alone', () => {
    expect(sanitizePath('/admin/guests')).toBe('/admin/guests')
    expect(sanitizePath('/')).toBe('/')
  })
})

describe('sanitizeUrl', () => {
  it('keeps the origin and scrubs the path', () => {
    expect(sanitizeUrl('https://wedi.alpmind.tech/guest/rsvp/abc?x=1')).toBe('https://wedi.alpmind.tech/guest/rsvp/:id')
  })

  it('handles span descriptions', () => {
    expect(sanitizeUrl('GET /api/guest-auth/token/abc?y=2')).toBe('GET /api/guest-auth/token/:id')
    expect(sanitizeUrl('GET https://x.dev/api/w/slug')).toBe('GET https://x.dev/api/w/:id')
  })
})

describe('scrubProps', () => {
  it('only touches URL-like keys', () => {
    const out = scrubProps({
      $current_url: 'https://wedi.alpmind.tech/w/anna?ref=1',
      $referrer: 'https://mail.example.com/inbox?id=9',
      $pathname: '/rsvp/abc',
      plan: 'premium',
    })
    expect(out).toEqual({
      $current_url: 'https://wedi.alpmind.tech/w/:id',
      $referrer: 'https://mail.example.com/inbox',
      $pathname: '/rsvp/:id',
      plan: 'premium',
    })
  })
})

describe('Sentry scrubbing', () => {
  it('scrubs request, transaction, spans and breadcrumbs', () => {
    const event = scrubSentryEvent({
      request: { url: 'https://wedi.alpmind.tech/guest/rsvp/abc?t=1', query_string: 't=1', cookies: 'a=b' },
      transaction: '/guest/rsvp/abc',
      spans: [{ description: 'GET /api/guest-auth/token/abc', data: { url: '/api/guest-auth/token/abc', 'http.query': '?t=1' } }],
      breadcrumbs: [{ category: 'navigation', data: { from: '/w/anna', to: '/rsvp/abc' } }],
    })
    expect(event.request).toEqual({ url: 'https://wedi.alpmind.tech/guest/rsvp/:id' })
    expect(event.transaction).toBe('/guest/rsvp/:id')
    expect(event.spans[0]).toEqual({ description: 'GET /api/guest-auth/token/:id', data: { url: '/api/guest-auth/token/:id' } })
    expect(event.breadcrumbs[0].data).toEqual({ from: '/w/:id', to: '/rsvp/:id' })
  })

  it('scrubs fetch breadcrumbs', () => {
    expect(scrubBreadcrumb({ category: 'fetch', data: { url: '/api/guest-auth/token/abc?x=1' } }).data.url).toBe('/api/guest-auth/token/:id')
  })
})
