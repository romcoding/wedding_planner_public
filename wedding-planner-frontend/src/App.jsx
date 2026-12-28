import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
import { useEffect } from 'react'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { GuestAuthProvider, useGuestAuth } from './contexts/GuestAuthContext'
import { WeddingProvider } from './contexts/WeddingContext'
import { trackRouteChange } from './utils/analytics'
import { trackPageview } from './lib/telemetry'
import { ROUTES } from './lib/routes'
import AdminLayout from './layouts/AdminLayout'

// Auth page (unified login + register)
import AuthPage from './pages/AuthPage'

// Admin pages
import GuestsPage from './pages/admin/GuestsPage'
import TasksPage from './pages/admin/TasksPage'
import CostsPage from './pages/admin/CostsPage'
import ContentPage from './pages/admin/ContentPage'
import AnalyticsPage from './pages/admin/AnalyticsPage'
import PlatformSecurityPage from './pages/admin/PlatformSecurityPage'
import WeddingManagement from './pages/admin/WeddingManagement'
import InvitationsPage from './pages/admin/InvitationsPage'
import EventsPage from './pages/admin/EventsPage'
import VenuesPage from './pages/admin/VenuesPage'
import SeatingChartPage from './pages/admin/SeatingChartPage'
import SettingsPage from './pages/admin/SettingsPage'
import UsersPage from './pages/admin/UsersPage'
import QuickSetupPage from './pages/admin/QuickSetupPage'
import BillingPage from './pages/admin/BillingPage'
import OnboardingWizard from './pages/admin/OnboardingWizard'
import PlanGate from './components/PlanGate'
import FeaturePaywall from './components/FeaturePaywall'
import WebsiteBuilderPage from './features/website/WebsiteBuilderPage'

// Guest pages
import GuestLogin from './pages/guest/GuestLogin'
import GuestPage from './pages/guest/GuestPage'
import GuestEntry from './pages/guest/GuestEntry'
import WeddingPortal from './pages/guest/WeddingPortal'
import PublicLandingPage from './pages/PublicLandingPage'
import DemoPage from './pages/Demo'
import VerifyEmailPage from './pages/VerifyEmailPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import { PrivacyPage, ImprintPage } from './pages/LegalPages'
import NotFoundPage from './pages/NotFound'

// Premium screens opened by address on the free plan explain themselves instead of failing.
function Premium({ name, description, children }) {
  return (
    <PlanGate plan="premium" fallback={<FeaturePaywall featureName={name} featureDescription={description} requiredPlan="premium" />}>
      {children}
    </PlanGate>
  )
}

// Moodboard loads in isolated iframe
function MoodboardFrame() {
  return (
    <div className="-mx-4 -mb-4 lg:-m-8 min-h-[calc(100vh-2rem)]">
      <iframe
        src="/moodboard.html"
        title="Moodboard"
        className="w-full h-[calc(100vh-6rem)] min-h-[600px] border-0 rounded-lg"
        style={{ display: 'block' }}
      />
    </div>
  )
}

// The backend/email service emails top-level `/rsvp/:token` links (see
// services/urls.py:rsvp_link). The actual guest flow lives under /guest/*
// so it can access GuestAuthContext — redirect into it
// rather than duplicating GuestEntry here.
// Exported for the route-link contract test (see __tests__/routes.test.jsx).
export function RsvpRedirect() {
  const { token } = useParams()
  return <Navigate to={ROUTES.GUEST_RSVP(token)} replace />
}

function AuthGuard({ children }) {
  const { user, loading } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/auth?tab=login" replace />
  return children
}

function AdminRouteGuard({ allowRoles, user, element, fallbackTo = '/admin/guests', platformAdminOnly = false }) {
  if (!user) return <Navigate to="/auth?tab=login" replace />
  // Platform-only screens (backed entirely by require_platform_admin on the
  // backend) are gated on the real capability, not the wedding-owner role —
  // every couple has role 'admin' but is never a platform admin.
  if (platformAdminOnly) {
    return user.is_platform_admin ? element : <Navigate to={fallbackTo} replace />
  }
  if (!allowRoles || allowRoles.length === 0) return element
  if (allowRoles.includes(user.role)) return element
  return <Navigate to={fallbackTo} replace />
}

function GuestRoutes() {
  const { guest, loading } = useGuestAuth()

  if (loading) return null

  return (
    <Routes>
      <Route path="login" element={guest ? <Navigate to="/guest/info" replace /> : <GuestLogin />} />
      {/* Personal link: exchanges the token, then shows the page */}
      <Route path="rsvp/:token" element={<GuestEntry />} />
      <Route index element={<Navigate to={guest ? '/guest/info' : '/guest/login'} replace />} />
      <Route path="info" element={guest ? <GuestPage /> : <Navigate to="/guest/login" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

function AppRoutes() {
  const { user, loading } = useAuth()
  const location = useLocation()

  useEffect(() => {
    trackRouteChange(location.pathname, document.title)
    trackPageview()
  }, [location.pathname])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-lg">Loading...</div>
      </div>
    )
  }

  return (
    <Routes>
      {/* ── Public: Tenant Guest Portal (/w/:slug) ── */}
      <Route path="/w/:slug" element={<WeddingPortal />} />

      {/* ── Unified Auth Page (new) ── */}
      <Route
        path="/auth"
        element={user ? <Navigate to="/dashboard" replace /> : <AuthPage />}
      />

      {/* ── Dashboard shortcut ── */}
      <Route
        path="/dashboard"
        element={
          <AuthGuard>
            <Navigate to={user?.role === 'planner' ? '/admin/guests' : '/admin/wedding'} replace />
          </AuthGuard>
        }
      />

      {/* ── Onboarding (post-signup wizard) ── */}
      <Route
        path="/onboarding"
        element={user ? <OnboardingWizard /> : <Navigate to="/auth?tab=login" replace />}
      />

      {/* ── Public Landing ── */}
      <Route path="/" element={<PublicLandingPage />} />

      {/* ── Public Demo (read-only sample dashboard) ── */}
      <Route path="/demo" element={<DemoPage />} />

      {/* ── Legal pages ── */}
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/imprint" element={<ImprintPage />} />
      <Route path="/datenschutz" element={<Navigate to="/privacy" replace />} />
      <Route path="/impressum" element={<Navigate to="/imprint" replace />} />

      {/* ── Email verification & password reset (public, no auth required) ── */}
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* ── Guest Routes (existing RSVP portal) ── */}
      <Route path="/guest/*" element={<GuestRoutes />} />

      {/* ── Canonical invitation link emailed by the backend ── */}
      <Route path="/rsvp/:token" element={<RsvpRedirect />} />

      {/* ── Admin Routes ── */}
      <Route
        path="/admin"
        element={user ? <AdminLayout /> : <Navigate to="/auth?tab=login" replace />}
      >
        <Route
          index
          element={
            <Navigate to={user?.role === 'planner' ? '/admin/guests' : '/admin/wedding'} replace />
          }
        />

        {/* Planner-visible */}
        <Route path="guests" element={<AdminRouteGuard user={user} allowRoles={['admin', 'planner']} element={<GuestsPage />} />} />
        <Route path="tasks" element={<AdminRouteGuard user={user} allowRoles={['admin', 'planner']} element={<TasksPage />} />} />
        <Route path="events" element={<AdminRouteGuard user={user} allowRoles={['admin', 'planner']} element={<Premium name="Timeline" description="Plan the day hour by hour and show guests the parts they need."><EventsPage /></Premium>} />} />
        <Route path="venues" element={<AdminRouteGuard user={user} allowRoles={['admin', 'planner']} element={<Premium name="Venues" description="Collect, visit and compare places in one list."><VenuesPage /></Premium>} />} />
        <Route path="seating" element={<AdminRouteGuard user={user} allowRoles={['admin', 'planner']} element={<Premium name="Seating Chart" description="Give everyone a seat by dragging names onto tables."><SeatingChartPage /></Premium>} />} />
        <Route path="moodboard" element={<AdminRouteGuard user={user} allowRoles={['admin', 'planner']} element={<Premium name="Moodboard" description="Collect pictures, colours and ideas on one board."><MoodboardFrame /></Premium>} />} />

        {/* Admin-only */}
        <Route path="wedding" element={<AdminRouteGuard user={user} allowRoles={['admin', 'super_admin']} element={<WeddingManagement />} fallbackTo="/admin/guests" />} />
        <Route path="images" element={<Navigate to="/admin/website" replace />} />
        <Route path="website" element={<AdminRouteGuard user={user} allowRoles={['admin', 'super_admin']} element={<WebsiteBuilderPage />} fallbackTo="/admin/guests" />} />
        <Route path="invitations" element={<AdminRouteGuard user={user} allowRoles={['admin', 'super_admin']} element={<Premium name="Invitations & Reminders" description="Invite guests by email and remind those who have not answered."><InvitationsPage /></Premium>} fallbackTo="/admin/guests" />} />
        <Route path="rsvp-reminders" element={<Navigate to="/admin/invitations" replace />} />
        <Route path="costs" element={<AdminRouteGuard user={user} allowRoles={['admin', 'super_admin']} element={<CostsPage />} fallbackTo="/admin/guests" />} />
        <Route path="content" element={<AdminRouteGuard user={user} platformAdminOnly element={<ContentPage />} fallbackTo="/admin/guests" />} />
        <Route path="analytics" element={<AdminRouteGuard user={user} allowRoles={['admin', 'super_admin']} element={<AnalyticsPage />} fallbackTo="/admin/guests" />} />
        <Route path="platform/security" element={<AdminRouteGuard user={user} platformAdminOnly element={<PlatformSecurityPage />} fallbackTo="/admin/guests" />} />
        <Route path="users" element={<AdminRouteGuard user={user} platformAdminOnly element={<UsersPage />} fallbackTo="/admin/guests" />} />
        <Route path="billing" element={<AdminRouteGuard user={user} allowRoles={['admin', 'planner', 'super_admin']} element={<BillingPage />} fallbackTo="/admin/guests" />} />
        <Route path="settings" element={<AdminRouteGuard user={user} allowRoles={['admin', 'planner', 'super_admin']} element={<SettingsPage />} />} />
        <Route path="setup" element={<AdminRouteGuard user={user} allowRoles={['admin', 'super_admin', 'planner']} element={<QuickSetupPage />} fallbackTo="/admin/guests" />} />
      </Route>

      {/* Legacy auth redirects — keep for backward compat */}
      <Route
        path="/admin/login"
        element={user ? <Navigate to="/dashboard" replace /> : <Navigate to="/auth?tab=login" replace />}
      />
      <Route
        path="/admin/register"
        element={user ? <Navigate to="/dashboard" replace /> : <Navigate to="/auth?tab=register" replace />}
      />

      {/* ── Not found ── */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

function App() {
  return (
    <AuthProvider>
      <GuestAuthProvider>
        <WeddingProvider>
          <AppRoutes />
        </WeddingProvider>
      </GuestAuthProvider>
    </AuthProvider>
  )
}

export default App
