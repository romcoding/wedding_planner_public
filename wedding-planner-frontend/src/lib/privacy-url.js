// Strips secrets and personal identifiers out of URLs before they leave the
// browser for third-party telemetry (PostHog, Sentry).
//
// Guest RSVP links, invitation tracking pixels and wedding slugs carry tokens
// or couple names in the path, and verify/reset links carry tokens in the
// query string. Analytics never needs either, so:
//   - the query string and hash are always dropped
//   - the segment after a known token/slug prefix becomes ":id"

const ID_SEGMENT = /\/(rsvp|token|open|w|by-slug|s)\/[^/?#]+/g

export function sanitizePath(path) {
  if (path == null) return path
  const bare = String(path).split(/[?#]/)[0]
  return bare.replace(ID_SEGMENT, '/$1/:id')
}

export function sanitizeUrl(value) {
  if (typeof value !== 'string' || value === '') return value
  try {
    const url = new URL(value)
    return url.origin + sanitizePath(url.pathname)
  } catch {
    // Relative path, or a span description such as "GET /api/guests/token/abc".
    return value
      .split(' ')
      .map((part) => (part.startsWith('/') || part.includes('://') ? sanitizeAny(part) : part))
      .join(' ')
  }
}

function sanitizeAny(part) {
  try {
    const url = new URL(part)
    return url.origin + sanitizePath(url.pathname)
  } catch {
    return sanitizePath(part)
  }
}

const URL_KEY = /(url|referrer|pathname|href)$/i

// Sanitizes every URL-like property in a flat property bag (PostHog event
// properties, $set, $set_once). Returns a new object.
export function scrubProps(props) {
  if (!props || typeof props !== 'object') return props
  const out = {}
  for (const [key, value] of Object.entries(props)) {
    out[key] = typeof value === 'string' && URL_KEY.test(key) ? sanitizeUrl(value) : value
  }
  return out
}
