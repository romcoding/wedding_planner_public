// Pure helpers for the "Invitations & Reminders" page.
import { formatLocalDate } from './dates'
import { guestLocale } from './guestCopy'

export const MESSAGE_LANGUAGES = {
  de: { label: 'Deutsch', button: 'Jetzt antworten' },
  en: { label: 'English', button: 'Answer now' },
  fr: { label: 'Français', button: 'Répondre' },
}

const TEXTS = {
  de: {
    invitation: {
      subject: (c) => `Einladung zur Hochzeit von ${c}`,
      message: (c, d) => `Hallo {guest_name}\n\nWir heiraten${d ? ` am ${d}` : ''} und möchten diesen Tag mit dir feiern.\n\nÜber den Knopf unten findest du alle Angaben und kannst uns sagen, ob du dabei bist.\n\nWir freuen uns auf dich!\n${c}`,
    },
    reminder: {
      subject: () => 'Bist du an unserer Hochzeit dabei?',
      message: (c, d) => `Hallo {guest_name}\n\nWir planen gerade die letzten Einzelheiten${d ? ` für den ${d}` : ''} und haben noch keine Antwort von dir.\n\nSagst du uns kurz, ob du kommst? Es dauert nur eine Minute.\n\nVielen Dank!\n${c}`,
    },
  },
  en: {
    invitation: {
      subject: (c) => `You're invited to the wedding of ${c}`,
      message: (c, d) => `Dear {guest_name}\n\nWe're getting married${d ? ` on ${d}` : ''} and would love to celebrate with you.\n\nUse the button below to see the details and tell us if you can make it.\n\nWe can't wait to see you!\n${c}`,
    },
    reminder: {
      subject: () => 'Can you make it to our wedding?',
      message: (c, d) => `Hi {guest_name}\n\nWe're settling the last details${d ? ` for ${d}` : ''} and haven't heard from you yet.\n\nCould you let us know if you're coming? It only takes a minute.\n\nThank you!\n${c}`,
    },
  },
  fr: {
    invitation: {
      subject: (c) => `Invitation au mariage de ${c}`,
      message: (c, d) => `Bonjour {guest_name}\n\nNous nous marions${d ? ` le ${d}` : ''} et aimerions fêter ce jour avec toi.\n\nLe bouton ci-dessous te donne toutes les informations et te permet de répondre.\n\nNous nous réjouissons de te voir !\n${c}`,
    },
    reminder: {
      subject: () => 'Seras-tu présent·e à notre mariage ?',
      message: (c, d) => `Bonjour {guest_name}\n\nNous réglons les derniers détails${d ? ` pour le ${d}` : ''} et n'avons pas encore ta réponse.\n\nPeux-tu nous dire si tu viens ? Cela ne prend qu'une minute.\n\nMerci !\n${c}`,
    },
  },
}

export function coupleNames(wedding) {
  return [wedding?.partner_one_name, wedding?.partner_two_name].filter(Boolean).join(' & ')
}

export function defaultMessage(kind, language, wedding) {
  const t = (TEXTS[language] || TEXTS.en)[kind]
  const couple = coupleNames(wedding)
  const date = formatLocalDate(wedding?.wedding_date, guestLocale(language))
  return { subject: t.subject(couple), message: t.message(couple, date) }
}

export function fillMessage(text, guest) {
  return String(text || '')
    .replaceAll('{guest_name}', (guest?.name || '').split(' ')[0])
    .replaceAll('{rsvp_link}', guest?.rsvp_link || '')
}

// Who should get it by default: invitations go to everyone reachable who was not
// invited yet, reminders to everyone reachable who has not answered.
export function preselect(guests, kind) {
  return new Set(
    guests
      .filter((g) => g.email && (kind === 'reminder' ? g.rsvp_status === 'pending' : !g.invited_at && g.rsvp_status === 'pending'))
      .map((g) => g.guest_id)
  )
}

export function chunk(list, size) {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

// The database stores UTC as "YYYY-MM-DD HH:MM:SS".
export function parseDbDate(value) {
  return value ? new Date(`${String(value).replace(' ', 'T')}Z`) : null
}
