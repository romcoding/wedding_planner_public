// Build-time product edition, chosen by the host's environment variables.
//
//   full      AI Wedding OS: every feature, including the Wedi assistant and
//             AI website drafting. Default, used by the Cloudflare deployment.
//   template  Wedi planner without AI: the same planning tools (guests, RSVPs,
//             budget, tasks, seating, website builder), no assistant and no AI
//             drafting. Used by the Vercel deployment on wedi.alpmind.tech.
//
// Set VITE_EDITION=template (and optionally VITE_PRODUCT_NAME) at build time.
// The backend still enforces plans; this switch only hides AI surfaces.
const edition = String(import.meta.env.VITE_EDITION || 'full').trim().toLowerCase()

export const EDITION = edition === 'template' ? 'template' : 'full'
export const AI_ENABLED = EDITION === 'full'

// Long name (page titles, onboarding) and short name (nav, footer).
export const PRODUCT_NAME =
  import.meta.env.VITE_PRODUCT_NAME || (AI_ENABLED ? 'AI Wedding OS' : 'Wedi')
export const SHORT_NAME =
  import.meta.env.VITE_PRODUCT_NAME || (AI_ENABLED ? 'Wedding OS' : 'Wedi')
