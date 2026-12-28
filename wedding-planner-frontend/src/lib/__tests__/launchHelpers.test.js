import { describe, expect, it } from 'vitest'
import { chunk, defaultMessage, fillMessage, preselect } from '../invitations'
import { guestCopy, weddingIcs } from '../guestCopy'
import { fitInto, scaledSize } from '../imageUpload'

const wedding = { partner_one_name: 'Anna', partner_two_name: 'Luca', wedding_date: '2027-06-19' }

describe('invitations', () => {
  it('writes the couple into every language and both kinds', () => {
    for (const language of ['de', 'en', 'fr']) {
      for (const kind of ['invitation', 'reminder']) {
        const { subject, message } = defaultMessage(kind, language, wedding)
        expect(subject.length).toBeGreaterThan(5)
        expect(message).toContain('Anna & Luca')
        expect(message).toContain('{guest_name}')
      }
    }
  })

  it('writes the date the way the language does', () => {
    expect(defaultMessage('invitation', 'de', wedding).message).toContain('am 19. Juni 2027')
  })

  it('suggests only people who can still be reached and have not answered', () => {
    const guests = [
      { guest_id: 'new', email: 'a@x.ch', rsvp_status: 'pending' },
      { guest_id: 'invited', email: 'b@x.ch', rsvp_status: 'pending', invited_at: '2026-12-01 10:00:00' },
      { guest_id: 'no-mail', email: '', rsvp_status: 'pending' },
      { guest_id: 'coming', email: 'c@x.ch', rsvp_status: 'confirmed' },
    ]
    expect([...preselect(guests, 'invitation')]).toEqual(['new'])
    expect([...preselect(guests, 'reminder')]).toEqual(['new', 'invited'])
  })

  it('fills placeholders and splits batches', () => {
    expect(fillMessage('Hallo {guest_name}', { name: 'Mia Keller' })).toBe('Hallo Mia')
    expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]])
  })
})

describe('guest page', () => {
  it('has the same texts in every language', () => {
    const keys = Object.keys(guestCopy('en')).sort()
    expect(Object.keys(guestCopy('de')).sort()).toEqual(keys)
    expect(Object.keys(guestCopy('fr')).sort()).toEqual(keys)
    expect(guestCopy('it')).toBe(guestCopy('en'))
  })

  it('creates an all-day calendar entry that also works at the end of a month', () => {
    const ics = weddingIcs({ title: 'Anna & Luca', date: '2027-02-28', location: 'Zürich; See' })
    expect(ics).toContain('DTSTART;VALUE=DATE:20270228')
    expect(ics).toContain('DTEND;VALUE=DATE:20270301')
    expect(ics).toContain('LOCATION:Zürich\\; See')
    expect(weddingIcs({ title: 'x', date: '' })).toBeNull()
  })
})

describe('pictures', () => {
  it('shrinks without distorting and never enlarges the stored file', () => {
    expect(scaledSize(4000, 3000, 1400)).toEqual({ width: 1400, height: 1050 })
    expect(scaledSize(200, 100, 1400)).toEqual({ width: 200, height: 100 })
    expect(fitInto({ width: 1000, height: 2000 }, 520)).toEqual({ width: 260, height: 520 })
  })
})
