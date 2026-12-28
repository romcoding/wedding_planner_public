// Texts for everything a wedding guest sees without the couple's own website:
// the personal invitation page, its loading/error states and /w/:slug.
export const GUEST_LANGUAGES = [
  { code: 'de', label: 'DE', locale: 'de-CH' },
  { code: 'en', label: 'EN', locale: 'en-GB' },
  { code: 'fr', label: 'FR', locale: 'fr-CH' },
]

const COPY = {
  de: {
    hello: (n) => `Hallo ${n}`,
    marrying: 'Wir heiraten',
    loading: 'Deine Einladung wird geladen …',
    question: 'Bist du dabei?',
    questionMany: 'Seid ihr dabei?',
    yes: 'Ja, gerne',
    no: 'Leider nicht',
    who: 'Wer kommt?',
    diet: 'Essen: Vorlieben, Unverträglichkeiten, Allergien',
    dietHint: 'z. B. vegetarisch, keine Nüsse',
    overnight: 'Wir übernachten vor Ort',
    overnightOne: 'Ich übernachte vor Ort',
    song: 'Ein Lied, das nicht fehlen darf',
    note: 'Nachricht an das Brautpaar',
    send: 'Antwort senden',
    saving: 'Wird gesendet …',
    pickOne: 'Bitte wähle mindestens eine Person aus.',
    failed: 'Das hat nicht geklappt. Bitte versuche es noch einmal.',
    thanksYes: 'Wunderbar, wir freuen uns!',
    thanksNo: 'Schade, danke fürs Bescheidgeben.',
    saved: 'Deine Antwort ist gespeichert. Du kannst sie über deinen persönlichen Link jederzeit ändern.',
    change: 'Antwort ändern',
    programme: 'Programm',
    website: 'Zur Hochzeitswebsite',
    calendar: 'In den Kalender',
    coming: 'Dabei',
    invalidTitle: 'Dieser Link funktioniert nicht',
    invalidBody: 'Bitte prüfe, ob der Link vollständig ist, oder frage das Brautpaar nach einem neuen.',
    linkOnlyTitle: 'Bitte öffne deinen persönlichen Link',
    linkOnlyBody: 'Du findest ihn in der E-Mail oder auf der Karte, mit der du eingeladen wurdest. Kein Link zur Hand? Das Brautpaar kann ihn dir noch einmal schicken.',
    portalBody: 'Schön, dass du hier bist. Zum Antworten öffne bitte den persönlichen Link aus deiner Einladung.',
    daysToGo: (n) => (n === 1 ? 'Morgen ist es so weit' : `Noch ${n} Tage`),
    today: 'Heute ist es so weit',
  },
  en: {
    hello: (n) => `Hello ${n}`,
    marrying: "We're getting married",
    loading: 'Loading your invitation …',
    question: 'Will you be there?',
    questionMany: 'Will you be there?',
    yes: 'Yes, gladly',
    no: "Sorry, can't make it",
    who: 'Who is coming?',
    diet: 'Food: preferences, intolerances, allergies',
    dietHint: 'e.g. vegetarian, no nuts',
    overnight: 'We are staying overnight',
    overnightOne: 'I am staying overnight',
    song: 'A song that must be played',
    note: 'Message to the couple',
    send: 'Send answer',
    saving: 'Sending …',
    pickOne: 'Please choose at least one person.',
    failed: "That didn't work. Please try again.",
    thanksYes: "Wonderful, we can't wait!",
    thanksNo: "We'll miss you. Thanks for letting us know.",
    saved: 'Your answer is saved. You can change it any time using your personal link.',
    change: 'Change answer',
    programme: 'Programme',
    website: 'Open the wedding website',
    calendar: 'Add to calendar',
    coming: 'Coming',
    invalidTitle: "This link doesn't work",
    invalidBody: 'Please check that the link is complete, or ask the couple for a new one.',
    linkOnlyTitle: 'Please open your personal link',
    linkOnlyBody: "You'll find it in the email or on the card you were invited with. Can't find it? The couple can send it again.",
    portalBody: "We're glad you're here. To answer, please open the personal link in your invitation.",
    daysToGo: (n) => (n === 1 ? 'Tomorrow is the day' : `${n} days to go`),
    today: 'Today is the day',
  },
  fr: {
    hello: (n) => `Bonjour ${n}`,
    marrying: 'Nous nous marions',
    loading: 'Chargement de ton invitation …',
    question: 'Seras-tu des nôtres ?',
    questionMany: 'Serez-vous des nôtres ?',
    yes: 'Oui, avec plaisir',
    no: 'Malheureusement non',
    who: 'Qui vient ?',
    diet: 'Repas : préférences, intolérances, allergies',
    dietHint: 'p. ex. végétarien, sans noix',
    overnight: 'Nous dormons sur place',
    overnightOne: 'Je dors sur place',
    song: 'Une chanson à ne pas oublier',
    note: 'Message aux mariés',
    send: 'Envoyer la réponse',
    saving: 'Envoi …',
    pickOne: 'Merci de choisir au moins une personne.',
    failed: "Cela n'a pas fonctionné. Merci de réessayer.",
    thanksYes: 'Merveilleux, nous nous réjouissons !',
    thanksNo: 'Dommage, merci de nous avoir prévenus.',
    saved: 'Ta réponse est enregistrée. Tu peux la modifier à tout moment avec ton lien personnel.',
    change: 'Modifier la réponse',
    programme: 'Programme',
    website: 'Voir le site du mariage',
    calendar: 'Ajouter au calendrier',
    coming: 'Présent·e·s',
    invalidTitle: 'Ce lien ne fonctionne pas',
    invalidBody: 'Vérifie que le lien est complet ou demande-en un nouveau aux mariés.',
    linkOnlyTitle: 'Merci d’ouvrir ton lien personnel',
    linkOnlyBody: "Il se trouve dans l'e-mail ou sur la carte d'invitation. Introuvable ? Les mariés peuvent te le renvoyer.",
    portalBody: 'Quel plaisir de te voir ici. Pour répondre, ouvre le lien personnel de ton invitation.',
    daysToGo: (n) => (n === 1 ? "C'est demain" : `Encore ${n} jours`),
    today: "C'est aujourd'hui",
  },
}

export function guestCopy(language) {
  return COPY[language] || COPY.en
}

export function guestLocale(language) {
  return (GUEST_LANGUAGES.find((l) => l.code === language) || GUEST_LANGUAGES[1]).locale
}

export function browserGuestLanguage() {
  const code = (typeof navigator === 'undefined' ? '' : navigator.language || '').slice(0, 2).toLowerCase()
  return COPY[code] ? code : 'en'
}

const icsText = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')

// An all-day calendar entry for the wedding date ("YYYY-MM-DD…"); null without a date.
export function weddingIcs({ title, date, location, url }) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date || ''))
  if (!m) return null
  const day = `${m[1]}${m[2]}${m[3]}`
  const next = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1)).toISOString().slice(0, 10).replaceAll('-', '')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wedi//Invitation//EN', 'BEGIN:VEVENT',
    `UID:${day}-${encodeURIComponent(title)}@wedi`,
    `DTSTAMP:${day}T000000Z`,
    `DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${next}`,
    `SUMMARY:${icsText(title)}`,
    ...(location ? [`LOCATION:${icsText(location)}`] : []),
    ...(url ? [`URL:${url}`] : []),
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
}
