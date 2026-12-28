import { GUEST_LANGUAGES } from '../../lib/guestCopy'

// Calm frame around everything guests see: cream background, one column.
export default function GuestShell({ language, onLanguage, children }) {
  return (
    <main lang={language} className="min-h-screen bg-[#FAF6F0] px-4 pb-16 text-[#2B2B28]">
      <div className="mx-auto max-w-xl">
        <div className="flex h-16 items-center justify-end gap-1">
          {onLanguage &&
            GUEST_LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => onLanguage(l.code)}
                aria-pressed={language === l.code}
                className={`min-h-[40px] min-w-[40px] rounded-full px-2 text-sm ${
                  language === l.code ? 'bg-[#2D4A3E] font-semibold text-white' : 'text-[#2D4A3E] hover:bg-white'
                }`}
              >
                {l.label}
              </button>
            ))}
        </div>
        {children}
      </div>
    </main>
  )
}

export function GuestNotice({ title, body, children }) {
  return (
    <div className="mt-16 rounded-2xl border border-[#E8DFD2] bg-white p-8 text-center">
      <h1 className="font-display text-2xl text-[#2D4A3E]">{title}</h1>
      <p className="mt-3 leading-relaxed text-[#5B574F]">{body}</p>
      {children}
    </div>
  )
}
