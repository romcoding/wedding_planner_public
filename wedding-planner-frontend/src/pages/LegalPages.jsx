import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AI_ENABLED, SHORT_NAME } from '../config/edition'
import { telemetryEnabled } from '../lib/telemetry'

export const CONTACT_EMAIL = 'hallo@wedi.party'
const ADDRESS = ['Alpmind Labs', 'Förrlibuckstrasse', 'Zürich, Switzerland']

// Keep in step with what the app really does (see lib/telemetry.js and the
// services the backend calls). Region = where the provider is based or stores data.
const PROVIDERS = {
  en: [
    ['Cloudflare', 'hosting, database, protection against attacks', 'USA, worldwide network'],
    ['Resend', 'sending emails (confirmation, password, invitations)', 'USA'],
    ['Stripe', 'payments; card details go to Stripe only', 'Ireland, USA'],
    ['Google Workspace', 'our mailbox when you write to us', 'Ireland, USA'],
    ...(telemetryEnabled()
      ? [
          ['PostHog', 'anonymous usage statistics, no cookies', 'EU (Germany)'],
          ['Sentry', 'technical error reports', 'EU (Germany)'],
        ]
      : []),
    ...(AI_ENABLED ? [['Anthropic', 'answers of the planning assistant', 'USA']] : []),
  ],
  de: [
    ['Cloudflare', 'Hosting, Datenbank, Schutz vor Angriffen', 'USA, weltweites Netz'],
    ['Resend', 'Versand von E-Mails (Bestätigung, Passwort, Einladungen)', 'USA'],
    ['Stripe', 'Zahlungen; Kartendaten gehen nur an Stripe', 'Irland, USA'],
    ['Google Workspace', 'unser Postfach, wenn du uns schreibst', 'Irland, USA'],
    ...(telemetryEnabled()
      ? [
          ['PostHog', 'anonyme Nutzungsstatistik, ohne Cookies', 'EU (Deutschland)'],
          ['Sentry', 'technische Fehlermeldungen', 'EU (Deutschland)'],
        ]
      : []),
    ...(AI_ENABLED ? [['Anthropic', 'Antworten der Planungshilfe', 'USA']] : []),
  ],
}

const PRIVACY = {
  en: {
    title: 'Privacy',
    intro: `This page explains which personal data ${SHORT_NAME} handles, why, and what you can decide.`,
    sections: [
      ['Who is responsible', [`Alpmind Labs, Förrlibuckstrasse, Zürich, Switzerland. Write to ${CONTACT_EMAIL} with any question about your data.`]],
      ['Data of couples', [
        'Your names, email address and password (stored only as a hash), and everything you enter for planning: date, place, guests, costs, tasks, venues, pictures and texts.',
        'We use it to run your account and the features you use. The basis is our contract with you.',
      ]],
      ['Data of guests', [
        'Couples enter the names and contact details of their guests. Guests add their answer and, if they wish, food needs, an overnight stay, a song and a message. Food needs can say something about health or religion, so please share only what the hosts need to know.',
        'The couple decides what is collected and sees the answers. We store this data on their behalf and never use it for advertising. If you are a guest and want something changed or deleted, please ask the couple first, or write to us.',
      ]],
      ['Service providers', ['We use the following providers. Some are in countries whose data protection law differs from Swiss or EU law; there we rely on recognised safeguards such as the EU standard contractual clauses or the Data Privacy Framework.'], 'providers'],
      ['Cookies and statistics', [
        'The planner sets no advertising or tracking cookies. Your sign-in is kept in the browser tab and ends when you close it. Wedding websites protected by a password set one necessary cookie so guests need to enter the password only once.',
        ...(telemetryEnabled() ? ['Usage statistics are anonymous: page views without personal links, no names, no recordings.'] : []),
      ]],
      ['How long we keep data', ['As long as your account exists. When you ask us to delete it, we remove your wedding including the guest list. We keep payment records for as long as the law requires.']],
      ['Your rights', [`You can ask what we store about you, have it corrected or deleted, receive a copy, or object to its use. An email to ${CONTACT_EMAIL} is enough. You can also contact the supervisory authority: in Switzerland the FDPIC (edoeb.admin.ch), in the EU the authority where you live.`]],
    ],
    updated: 'Last updated: December 2026',
    cols: ['Provider', 'Purpose', 'Where'],
  },
  de: {
    title: 'Datenschutz',
    intro: `Hier steht, welche Personendaten ${SHORT_NAME} bearbeitet, wozu, und was du entscheiden kannst.`,
    sections: [
      ['Wer verantwortlich ist', [`Alpmind Labs, Förrlibuckstrasse, Zürich, Schweiz. Bei Fragen zu deinen Daten schreib an ${CONTACT_EMAIL}.`]],
      ['Daten von Paaren', [
        'Eure Namen, eure E-Mail-Adresse, euer Passwort (nur als Prüfwert gespeichert) und alles, was ihr zur Planung eintragt: Datum, Ort, Gäste, Kosten, Aufgaben, Locations, Bilder und Texte.',
        'Wir brauchen das, um euer Konto und die genutzten Funktionen zu betreiben. Grundlage ist unser Vertrag mit euch.',
      ]],
      ['Daten von Gästen', [
        'Paare tragen Namen und Kontaktdaten ihrer Gäste ein. Gäste ergänzen ihre Antwort und, wenn sie möchten, Angaben zum Essen, zur Übernachtung, ein Lied und eine Nachricht. Angaben zum Essen können etwas über Gesundheit oder Religion verraten. Teile darum nur mit, was die Gastgeber wissen müssen.',
        'Das Paar entscheidet, was erfasst wird, und sieht die Antworten. Wir speichern diese Daten in seinem Auftrag und nutzen sie nie für Werbung. Möchtest du als Gast etwas ändern oder löschen lassen, wende dich zuerst an das Paar oder schreib uns.',
      ]],
      ['Dienstleister', ['Wir setzen die folgenden Dienstleister ein. Einige sitzen in Ländern, deren Datenschutzrecht vom schweizerischen oder europäischen abweicht. Dort stützen wir uns auf anerkannte Garantien wie die EU-Standardvertragsklauseln oder das Data Privacy Framework.'], 'providers'],
      ['Cookies und Statistik', [
        'Der Planer setzt keine Werbe- oder Tracking-Cookies. Deine Anmeldung bleibt im Browser-Tab gespeichert und endet, wenn du ihn schliesst. Hochzeitswebsites mit Passwort setzen ein notwendiges Cookie, damit Gäste das Passwort nur einmal eingeben müssen.',
        ...(telemetryEnabled() ? ['Die Nutzungsstatistik ist anonym: Seitenaufrufe ohne persönliche Links, keine Namen, keine Aufzeichnungen.'] : []),
      ]],
      ['Wie lange wir Daten behalten', ['Solange dein Konto besteht. Wenn du uns bittest, es zu löschen, entfernen wir eure Hochzeit samt Gästeliste. Zahlungsbelege bewahren wir so lange auf, wie es das Gesetz verlangt.']],
      ['Deine Rechte', [`Du kannst erfahren, was wir über dich speichern, es berichtigen oder löschen lassen, eine Kopie erhalten oder der Nutzung widersprechen. Eine E-Mail an ${CONTACT_EMAIL} genügt. Du kannst dich auch an die Aufsichtsbehörde wenden: in der Schweiz an den EDÖB (edoeb.admin.ch), in der EU an die Behörde an deinem Wohnort.`]],
    ],
    updated: 'Stand: Dezember 2026',
    cols: ['Dienst', 'Zweck', 'Ort'],
  },
}

function Frame({ title, docTitle, language, setLanguage, children }) {
  useEffect(() => {
    document.title = `${docTitle} · ${SHORT_NAME}`
  }, [docTitle])
  return (
    <main lang={language} className="min-h-screen bg-[#FAFAF8] px-6 py-8 text-[#2B2B28]">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between">
          <Link to="/" className="font-display text-xl text-[#2D4A3E]">{SHORT_NAME}</Link>
          <div className="flex gap-1">
            {['de', 'en'].map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={language === l}
                onClick={() => setLanguage(l)}
                className={`min-h-[40px] rounded-full px-3 text-sm ${language === l ? 'bg-[#2D4A3E] text-white' : 'text-[#2D4A3E]'}`}
              >
                {l === 'de' ? 'Deutsch' : 'English'}
              </button>
            ))}
          </div>
        </div>
        <h1 className="mt-12 font-display text-4xl text-[#2D4A3E]">{title}</h1>
        {children}
      </div>
    </main>
  )
}

const initialLanguage = () =>
  typeof navigator !== 'undefined' && String(navigator.language).toLowerCase().startsWith('de') ? 'de' : 'en'

export function PrivacyPage() {
  const [language, setLanguage] = useState(initialLanguage)
  const t = PRIVACY[language]
  return (
    <Frame title={t.title} docTitle={t.title} language={language} setLanguage={setLanguage}>
      <p className="mt-4 text-lg leading-relaxed">{t.intro}</p>
      {t.sections.map(([heading, paragraphs, extra]) => (
        <section key={heading} className="mt-9">
          <h2 className="font-display text-2xl text-[#2D4A3E]">{heading}</h2>
          {paragraphs.map((p) => (
            <p key={p} className="mt-3 leading-relaxed">{p}</p>
          ))}
          {extra === 'providers' && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>{t.cols.map((c) => <th key={c} scope="col" className="border-b border-[#D9D0C2] py-2 pr-4">{c}</th>)}</tr>
                </thead>
                <tbody>
                  {PROVIDERS[language].map((row) => (
                    <tr key={row[0]}>
                      {row.map((cell) => <td key={cell} className="border-b border-[#EFE7DB] py-2 pr-4 align-top">{cell}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
      <p className="mt-10 text-sm text-[#6B665C]">{t.updated}</p>
    </Frame>
  )
}

export function ImprintPage() {
  const [language, setLanguage] = useState(initialLanguage)
  const de = language === 'de'
  return (
    <Frame title={de ? 'Impressum' : 'Imprint'} docTitle={de ? 'Impressum' : 'Imprint'} language={language} setLanguage={setLanguage}>
      <address className="mt-6 not-italic leading-relaxed">
        {ADDRESS.map((line) => <div key={line}>{line}</div>)}
        <a className="mt-3 inline-block underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </address>
      <p className="mt-8 leading-relaxed">
        {de
          ? `${SHORT_NAME} ist ein Produkt von Alpmind Labs. Für Inhalte von Hochzeitswebsites sind die jeweiligen Paare verantwortlich. Bitte melde uns Inhalte, die Rechte verletzen; wir prüfen sie umgehend.`
          : `${SHORT_NAME} is a product of Alpmind Labs. Couples are responsible for the content of their wedding websites. Please tell us about content that violates someone's rights and we will look into it promptly.`}
      </p>
      <Link to="/privacy" className="mt-6 inline-block underline">{de ? 'Datenschutz' : 'Privacy'}</Link>
    </Frame>
  )
}
