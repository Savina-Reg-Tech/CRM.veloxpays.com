import { createBrowserRouter, RouterProvider, Navigate, type RouteObject } from 'react-router-dom'
import ProtectedRoute from '@/routes/ProtectedRoute'
import RoleGuard from '@/routes/RoleGuard'
import VerificationGate from '@/routes/VerificationGate'
import { ROUTE_ROLES } from '@/config/routeAccess'
import { RouteErrorScreen } from '@/components/ErrorScreen'
import AppLayout from '@/components/layout/AppLayout'
import AuthLayout from '@/components/layout/AuthLayout'
import LoginPage from '@/features/auth/pages/LoginPage'
import ForgotPasswordPage from '@/features/auth/pages/ForgotPasswordPage'
import SuperAdminDashboard from '@/features/dashboard/super-admin/SuperAdminDashboard'
import EmployeeDashboard from '@/features/dashboard/employee/EmployeeDashboard'
import EmployeesPage from '@/features/employees/pages/EmployeesPage'
import SettingsPage from '@/features/settings/pages/SettingsPage'
import ServicesPage from '@/features/services/pages/ServicesPage'
import CustomersPage from '@/features/customers/pages/CustomersPage'
import ApprovalsPage from '@/features/approvals/pages/ApprovalsPage'
import VerificationDashboardPage from '@/features/verification/pages/VerificationDashboardPage'
import VerificationReviewPage from '@/features/verification/pages/VerificationReviewPage'
import DashboardRedirect from './DashboardRedirect'
// Form Builder
import FormsListPage from '@/features/forms/pages/FormsListPage'
import FormBuilderPage from '@/features/forms/pages/FormBuilderPage'
import FormSubmissionsPage from '@/features/forms/pages/FormSubmissionsPage'
import FormAnalyticsPage from '@/features/forms/pages/FormAnalyticsPage'
import SpamLeadsPage from '@/features/forms/pages/SpamLeadsPage'
import BlockedDomainsPage from '@/features/forms/pages/BlockedDomainsPage'
import PublicFormPage from '@/features/forms/pages/PublicFormPage'
// VeloxVerse Admin
import VVAnalyticsPage from '@/features/veloxverse-admin/pages/VVAnalyticsPage'
import VVEsimDevicesPage from '@/features/veloxverse-admin/pages/VVEsimDevicesPage'
import VVNotificationsPage from '@/features/veloxverse-admin/pages/VVNotificationsPage'
import VVEsimListPage from '@/features/veloxverse-admin/pages/VVEsimListPage'
import VVEsimDetailPage from '@/features/veloxverse-admin/pages/VVEsimDetailPage'
import VVLoungePage from '@/features/veloxverse-admin/pages/VVLoungePage'
import VVLoungeBookingDetailPage from '@/features/veloxverse-admin/pages/VVLoungeBookingDetailPage'
import VVTransfersPage from '@/features/veloxverse-admin/pages/VVTransfersPage'
import VVFlightBookingsPage from '@/features/veloxverse-admin/pages/VVFlightBookingsPage'
import VVFlightBookingDetailPage from '@/features/veloxverse-admin/pages/VVFlightBookingDetailPage'
import VVFlightCancellationsPage from '@/features/veloxverse-admin/pages/VVFlightCancellationsPage'
import VVFlightCancellationDetailPage from '@/features/veloxverse-admin/pages/VVFlightCancellationDetailPage'
import VVAirlineChangesPage from '@/features/veloxverse-admin/pages/VVAirlineChangesPage'
import VVAirlineChangeDetailPage from '@/features/veloxverse-admin/pages/VVAirlineChangeDetailPage'
import VVFlightChangesPage from '@/features/veloxverse-admin/pages/VVFlightChangesPage'
import VVFlightChangeDetailPage from '@/features/veloxverse-admin/pages/VVFlightChangeDetailPage'
import VVPromoCodesPage from '@/features/veloxverse-admin/pages/VVPromoCodesPage'
import VVPromoCodeDetailPage from '@/features/veloxverse-admin/pages/VVPromoCodeDetailPage'
import VVReferEarnPage from '@/features/veloxverse-admin/pages/VVReferEarnPage'
import VVReferralDetailPage from '@/features/veloxverse-admin/pages/VVReferralDetailPage'
import VVPricingPage from '@/features/veloxverse-admin/pages/VVPricingPage'
import VVPaymentsPage from '@/features/veloxverse-admin/pages/VVPaymentsPage'
import VVRefundsPage from '@/features/veloxverse-admin/pages/VVRefundsPage'
import VVReconciliationPage from '@/features/veloxverse-admin/pages/VVReconciliationPage'
import VVSystemHealthPage from '@/features/veloxverse-admin/pages/VVSystemHealthPage'
import VVUsersListPage from '@/features/veloxverse-admin/pages/VVUsersListPage'
import VVUserDetailPage from '@/features/veloxverse-admin/pages/VVUserDetailPage'
import VVSupportListPage from '@/features/veloxverse-admin/pages/VVSupportListPage'
import VVSupportDetailPage from '@/features/veloxverse-admin/pages/VVSupportDetailPage'
import VVPointsPage from '@/features/veloxverse-admin/pages/VVPointsPage'
import VVClubPage from '@/features/veloxverse-admin/pages/VVClubPage'
import VVAuditLogPage from '@/features/veloxverse-admin/pages/VVAuditLogPage'
import VVAuditTracePage from '@/features/veloxverse-admin/pages/VVAuditTracePage'
import VVAuditJourneyPage from '@/features/veloxverse-admin/pages/VVAuditJourneyPage'
import VVAuditGuestPage from '@/features/veloxverse-admin/pages/VVAuditGuestPage'
import VVAuditBookingPage from '@/features/veloxverse-admin/pages/VVAuditBookingPage'
import VVAuditStuckPage from '@/features/veloxverse-admin/pages/VVAuditStuckPage'
import VVAuditErrorsPage from '@/features/veloxverse-admin/pages/VVAuditErrorsPage'
import VVAuditTrendsPage from '@/features/veloxverse-admin/pages/VVAuditTrendsPage'
import VVAuditAlertsPage from '@/features/veloxverse-admin/pages/VVAuditAlertsPage'
import VVAuditSettingsPage from '@/features/veloxverse-admin/pages/VVAuditSettingsPage'
import VVAuditCustomerPage from '@/features/veloxverse-admin/pages/VVAuditCustomerPage'
import VVApiLogsPage from '@/features/veloxverse-admin/pages/VVApiLogsPage'
import VVApiTimelinePage from '@/features/veloxverse-admin/pages/VVApiTimelinePage'
import VVApiHealthPage from '@/features/veloxverse-admin/pages/VVApiHealthPage'
import VVPickdropEmailsPage from '@/features/veloxverse-admin/pages/VVPickdropEmailsPage'
import VVDraftReviewPage from '@/features/veloxverse-admin/pages/VVDraftReviewPage'
import VVEmailTemplatesPage from '@/features/veloxverse-admin/pages/VVEmailTemplatesPage'
import VVEmailTemplateEditorPage from '@/features/veloxverse-admin/pages/VVEmailTemplateEditorPage'
import VVCountryAvailabilityPage from '@/features/veloxverse-admin/pages/VVCountryAvailabilityPage'

// Exported so tests can read each route's RoleGuard roles (see config/routeAccess.test.ts).
export const appRoutes: RouteObject[] = [
  // ── Public ──────────────────────────────────────────────────────
  {
    element: <AuthLayout />,
    errorElement: <RouteErrorScreen />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
    ],
  },

  // ── Public embed form (no auth, no layout) ───────────────────────
  // Its own boundary: a form embedded on someone else's site should show a small notice, not
  // a blank frame (and has no dashboard to go back to).
  { path: '/embed/:id', element: <PublicFormPage />, errorElement: <RouteErrorScreen compact /> },

  // ── Authenticated ────────────────────────────────────────────────
  {
    element: <ProtectedRoute />,
    errorElement: <RouteErrorScreen />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            // Confines unverified employees/agents/affiliates to the
            // Verification Dashboard until their account is activated.
            element: <VerificationGate />,
            // An errorElement replaces the element of the route it sits on. Placed here (inside
            // AppLayout), a page that fails to render keeps the sidebar and header, so staff can
            // simply navigate elsewhere.
            errorElement: <RouteErrorScreen compact />,
            children: [
          // Smart role-based redirect
          { path: '/dashboard', element: <DashboardRedirect /> },

          // Super Admin routes
          {
            element: <RoleGuard allowedRoles={ROUTE_ROLES.admin} />,
            children: [
              { path: '/dashboard/admin',               element: <SuperAdminDashboard /> },
              { path: '/dashboard/settings',            element: <SettingsPage /> },
              { path: '/dashboard/services',            element: <ServicesPage /> },
              { path: '/dashboard/verification-review', element: <VerificationReviewPage /> },
              // ── Form Builder ──────────────────────────────────────
              { path: '/dashboard/forms',                        element: <FormsListPage /> },
              { path: '/dashboard/forms/builder/:id',            element: <FormBuilderPage /> },
              { path: '/dashboard/forms/submissions/:id',        element: <FormSubmissionsPage /> },
              { path: '/dashboard/forms/analytics/:id',          element: <FormAnalyticsPage /> },
              { path: '/dashboard/forms/leads',                  element: <SpamLeadsPage /> },
              { path: '/dashboard/forms/spam',                   element: <SpamLeadsPage /> },
              { path: '/dashboard/forms/blocked-domains',        element: <BlockedDomainsPage /> },
              // ── VeloxVerse Admin ────────────────────────────────────
              { path: '/dashboard/veloxverse/analytics',              element: <VVAnalyticsPage /> },
              { path: '/dashboard/veloxverse/esim-orders',            element: <VVEsimListPage /> },
              { path: '/dashboard/veloxverse/esim-orders/:orderNo',   element: <VVEsimDetailPage /> },
              { path: '/dashboard/veloxverse/esim-devices',           element: <VVEsimDevicesPage /> },
              { path: '/dashboard/veloxverse/notifications',          element: <VVNotificationsPage /> },
              { path: '/dashboard/veloxverse/lounge',                 element: <VVLoungePage /> },
              { path: '/dashboard/veloxverse/lounge-bookings/:visitId', element: <VVLoungeBookingDetailPage /> },
              { path: '/dashboard/veloxverse/transfers',              element: <VVTransfersPage /> },
              { path: '/dashboard/veloxverse/flight-bookings',          element: <VVFlightBookingsPage /> },
              { path: '/dashboard/veloxverse/flight-bookings/:orderNo', element: <VVFlightBookingDetailPage /> },
              { path: '/dashboard/veloxverse/flight-cancellations',          element: <VVFlightCancellationsPage /> },
              { path: '/dashboard/veloxverse/flight-cancellations/:reference', element: <VVFlightCancellationDetailPage /> },
              { path: '/dashboard/veloxverse/flight-airline-changes', element: <VVAirlineChangesPage /> },
              { path: '/dashboard/veloxverse/flight-airline-changes/:reference', element: <VVAirlineChangeDetailPage /> },
              { path: '/dashboard/veloxverse/flight-changes',          element: <VVFlightChangesPage /> },
              { path: '/dashboard/veloxverse/flight-changes/:reference', element: <VVFlightChangeDetailPage /> },
              // ── Pick & Drop customer emails (ViaTovia inbox → VeloxVerse emails) ──
              { path: '/dashboard/veloxverse/pickdrop/emails',            element: <VVPickdropEmailsPage tab="review" /> },
              { path: '/dashboard/veloxverse/pickdrop/emails/unmatched',  element: <VVPickdropEmailsPage tab="unmatched" /> },
              { path: '/dashboard/veloxverse/pickdrop/emails/history',    element: <VVPickdropEmailsPage tab="history" /> },
              { path: '/dashboard/veloxverse/pickdrop/emails/inbox',      element: <VVPickdropEmailsPage tab="inbox" /> },
              { path: '/dashboard/veloxverse/pickdrop/emails/drafts/:id', element: <VVDraftReviewPage /> },
              { path: '/dashboard/veloxverse/settings/email-templates',      element: <VVEmailTemplatesPage /> },
              { path: '/dashboard/veloxverse/settings/email-templates/:key', element: <VVEmailTemplateEditorPage /> },
              { path: '/dashboard/veloxverse/country-availability',   element: <VVCountryAvailabilityPage /> },
              { path: '/dashboard/veloxverse/promo-codes',            element: <VVPromoCodesPage /> },
              { path: '/dashboard/veloxverse/promo-codes/:id',        element: <VVPromoCodeDetailPage /> },
              { path: '/dashboard/veloxverse/pricing',                element: <VVPricingPage /> },
              { path: '/dashboard/veloxverse/payments',               element: <VVPaymentsPage /> },
              { path: '/dashboard/veloxverse/refunds',                element: <VVRefundsPage /> },
              { path: '/dashboard/veloxverse/reconciliation',         element: <VVReconciliationPage /> },
              { path: '/dashboard/veloxverse/system-health',          element: <VVSystemHealthPage /> },
              { path: '/dashboard/veloxverse/users',                  element: <VVUsersListPage /> },
              { path: '/dashboard/veloxverse/users/:id',              element: <VVUserDetailPage /> },
              { path: '/dashboard/veloxverse/support',                element: <VVSupportListPage /> },
              { path: '/dashboard/veloxverse/support/:ticketId',      element: <VVSupportDetailPage /> },
              { path: '/dashboard/veloxverse/points',                 element: <VVPointsPage /> },
              { path: '/dashboard/veloxverse/refer-earn',             element: <VVReferEarnPage /> },
              { path: '/dashboard/veloxverse/refer-earn/:id',         element: <VVReferralDetailPage /> },
              { path: '/dashboard/veloxverse/club',                  element: <VVClubPage /> },
              // Audit-log settings & alert recipients stay admin-only (support gets 403 anyway).
              { path: '/dashboard/veloxverse/audit-logs/settings',                              element: <VVAuditSettingsPage /> },
            ],
          },

          // VeloxVerse customer-journey audit log — read-only screens. Support staff get these
          // (and nothing else on VeloxVerse); VeloxVerse masks customer PII for them, and the
          // CRM backend only lets the support role through for GET /admin/audit reads.
          {
            element: <RoleGuard allowedRoles={ROUTE_ROLES.auditRead} />,
            children: [
              { path: '/dashboard/veloxverse/audit-logs',                                       element: <VVAuditLogPage /> },
              { path: '/dashboard/veloxverse/audit-logs/api',                                   element: <VVApiLogsPage /> },
              { path: '/dashboard/veloxverse/audit-logs/api/timeline',                          element: <VVApiTimelinePage /> },
              { path: '/dashboard/veloxverse/audit-logs/api-health',                            element: <VVApiHealthPage /> },
              { path: '/dashboard/veloxverse/audit-logs/trace/:requestId',                      element: <VVAuditTracePage /> },
              { path: '/dashboard/veloxverse/audit-logs/journeys/:journeyId',                   element: <VVAuditJourneyPage /> },
              { path: '/dashboard/veloxverse/audit-logs/customers/:userId',                     element: <VVAuditCustomerPage /> },
              { path: '/dashboard/veloxverse/audit-logs/guests/:anonId',                        element: <VVAuditGuestPage /> },
              { path: '/dashboard/veloxverse/audit-logs/bookings/:referenceType/:referenceId',  element: <VVAuditBookingPage /> },
              { path: '/dashboard/veloxverse/audit-logs/stuck',                                 element: <VVAuditStuckPage /> },
              { path: '/dashboard/veloxverse/audit-logs/errors',                                element: <VVAuditErrorsPage /> },
              { path: '/dashboard/veloxverse/audit-logs/trends',                                element: <VVAuditTrendsPage /> },
              { path: '/dashboard/veloxverse/audit-logs/alerts',                                element: <VVAuditAlertsPage /> },
            ],
          },

          // Backward-compat redirect: /dashboard/velox-esim → /dashboard/customers
          { path: '/dashboard/velox-esim', element: <Navigate to="/dashboard/customers" replace /> },

          // User management route for creator roles
          {
            element: <RoleGuard allowedRoles={ROUTE_ROLES.staffManagement} />,
            children: [{ path: '/dashboard/employees', element: <EmployeesPage /> }],
          },

          {
            element: <RoleGuard allowedRoles={ROUTE_ROLES.customers} />,
            children: [
              { path: '/dashboard/customers', element: <CustomersPage /> },
              { path: '/dashboard/approvals', element: <ApprovalsPage /> },
            ],
          },

          // Verification dashboard for users who must complete KYC.
          {
            element: <RoleGuard allowedRoles={ROUTE_ROLES.selfVerification} />,
            children: [
              { path: '/dashboard/verification', element: <VerificationDashboardPage /> },
              { path: '/dashboard/me', element: <EmployeeDashboard /> },
            ],
          },
            ],
          },

          // ──────────────────────────────────────────────────────────
          // FUTURE ROLES — add here, zero structural changes needed
          // {
          //   element: <RoleGuard allowedRoles={['affiliate']} />,
          //   children: [{ path: '/dashboard/affiliate', element: <AffiliateDashboard /> }],
          // },
          // ──────────────────────────────────────────────────────────
        ],
      },
    ],
  },

  // ── Catch-all ────────────────────────────────────────────────────
  { path: '*', element: <Navigate to="/login" replace /> },
]

const router = createBrowserRouter(appRoutes)

export default function Router() {
  return <RouterProvider router={router} />
}
