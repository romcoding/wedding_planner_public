// Product analytics (PostHog) and error monitoring (Sentry).
//
// Both are off unless their env var is set, so the full edition and local
// development are unchanged. The Wedi template edition sets them in .env.wedi.
//
// Privacy choices (keep the privacy page in step if you change any of these):
//   - PostHog EU cloud, memory persistence: no cookies, no localStorage, so no
//     consent banner is needed. A reload counts as a new anonymous visitor.
//   - No autocapture, heatmaps, session recording or surveys: guest names and
//     other text on screen never reach PostHog. Only pageviews and the named
//     events in track() calls are sent.
//   - Never identify(): events stay anonymous.
//   - Every URL is passed through sanitizePath/sanitizeUrl first.
//   - Sentry: sendDefaultPii off, no session replay, URLs scrubbed the same way.
//   - Do Not Track is respected by PostHog.

import { EDITION } from '../config/edition'
import { sanitizePath, sanitizeUrl, scrubProps } from './privacy-url'

const env = import.meta.env
const POSTHOG_KEY = env.VITE_POSTHOG_KEY
const POSTHOG_HOST = env.VITE_POSTHOG_HOST || 'https://eu.i.posthog.com'
const SENTRY_DSN = env.VITE_SENTRY_DSN
const PRODUCT = env.VITE_ANALYTICS_PRODUCT || (EDITION === 'template' ? 'wedi' : 'wedding-os')

let posthog = null
let started = false
const pending = []
const MAX_PENDING = 50

export function telemetryEnabled() {
  return Boolean(POSTHOG_KEY || SENTRY_DSN)
}

export function initTelemetry() {
  if (started || typeof window === 'undefined' || env.MODE === 'test') return
  started = true
  if (SENTRY_DSN) {
    import('@sentry/react').then(startSentry).catch(() => {})
  }
  if (POSTHOG_KEY) {
    import('posthog-js').then(({ default: ph }) => startPostHog(ph)).catch(() => {})
  }
}

// Send a named product event. Safe to call before PostHog has loaded and when
// it is disabled. Keep properties free of names, emails and free text.
export function track(event, properties = {}) {
  if (!POSTHOG_KEY) return
  if (posthog) {
    posthog.capture(event, properties)
  } else if (pending.length < MAX_PENDING) {
    pending.push([event, properties])
  }
}

export function trackPageview() {
  track('$pageview')
}

function startPostHog(ph) {
  ph.init(POSTHOG_KEY, {
    api_host: POSTHOG_HOST,
    persistence: 'memory',
    person_profiles: 'identified_only',
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_performance: false,
    rageclick: false,
    disable_session_recording: true,
    disable_surveys: true,
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    respect_dnt: true,
    before_send: (event) => {
      if (!event) return event
      return {
        ...event,
        properties: scrubProps(event.properties),
        $set: scrubProps(event.$set),
        $set_once: scrubProps(event.$set_once),
      }
    },
  })
  ph.register({ product: PRODUCT, edition: EDITION })
  posthog = ph
  while (pending.length) {
    const [event, properties] = pending.shift()
    ph.capture(event, properties)
  }
}

function startSentry(Sentry) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: env.VITE_SENTRY_ENVIRONMENT || PRODUCT,
    release: env.VITE_GIT_SHA || undefined,
    sendDefaultPii: false,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: Number(env.VITE_SENTRY_TRACES_SAMPLE_RATE || 0.1),
    enableLogs: true,
    beforeSend: scrubSentryEvent,
    beforeSendTransaction: scrubSentryEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  })
  Sentry.setTag('product', PRODUCT)
}

export function scrubSentryEvent(event) {
  if (!event) return event
  if (event.request) {
    event.request.url = sanitizeUrl(event.request.url)
    delete event.request.query_string
    delete event.request.cookies
  }
  if (typeof event.transaction === 'string') {
    event.transaction = sanitizeUrl(event.transaction)
  }
  if (Array.isArray(event.spans)) {
    for (const span of event.spans) scrubSpan(span)
  }
  if (event.contexts?.trace?.data) scrubSpanData(event.contexts.trace.data)
  if (Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb)
  }
  return event
}

function scrubSpan(span) {
  if (typeof span.description === 'string') span.description = sanitizeUrl(span.description)
  if (span.data) scrubSpanData(span.data)
}

function scrubSpanData(data) {
  for (const key of Object.keys(data)) {
    if (/query|fragment/i.test(key)) delete data[key]
    else if (typeof data[key] === 'string' && /url|target|route|name/i.test(key)) data[key] = sanitizeUrl(data[key])
  }
}

export function scrubBreadcrumb(crumb) {
  if (!crumb) return crumb
  if (crumb.data) {
    for (const key of ['url', 'from', 'to']) {
      if (typeof crumb.data[key] === 'string') crumb.data[key] = sanitizeUrl(crumb.data[key])
    }
  }
  if (typeof crumb.message === 'string' && crumb.category === 'navigation') {
    crumb.message = sanitizePath(crumb.message)
  }
  return crumb
}
