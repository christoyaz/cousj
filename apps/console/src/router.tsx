// The console's routes (design 06 §1.3, §3.1): a data router with one lazy chunk per page. A page joins
// only once its build step has merged; until then every path but the shell's own shows "Page not found".
import type { RouteObject } from 'react-router';
import { RouteError } from './components/RouteError';
import { Shell } from './components/Shell';
import { RequireStaff } from './auth/RequireStaff';
import type { AppEnv, Config } from './config';

/** The shell's loading fallback: nothing to draw. */
function Empty() {
  return null;
}

export function createRoutes(
  appEnv: AppEnv,
  idpEndSessionUrls: Config['idpEndSessionUrls'] = {},
): RouteObject[] {
  return [
    {
      path: '/',
      element: (
        <RequireStaff>
          <Shell appEnv={appEnv} idpEndSessionUrls={idpEndSessionUrls} />
        </RequireStaff>
      ),
      // A page that fails to load (a chunk the browser cannot fetch) shows the console's own screen inside the shell,
      // so the sidebar and Sign out stay in reach; the shell route's error element draws the shell around it.
      errorElement: (
        <RequireStaff>
          <Shell appEnv={appEnv} idpEndSessionUrls={idpEndSessionUrls}>
            <RouteError />
          </Shell>
        </RequireStaff>
      ),
      HydrateFallback: Empty,
      children: [
        {
          index: true,
          lazy: async () => ({
            Component: (await import('./pages/overview/OverviewPage')).OverviewPage,
          }),
        },
        {
          path: 'audit',
          lazy: async () => ({
            Component: (await import('./pages/audit/AuditPage')).AuditPage,
          }),
        },
        {
          path: 'campuses',
          lazy: async () => ({
            Component: (await import('./pages/campuses/CampusesPage')).CampusesPage,
          }),
        },
        {
          path: 'campuses/:id',
          lazy: async () => ({
            Component: (await import('./pages/campuses/CampusDetailPage')).CampusDetailPage,
          }),
        },
        {
          path: 'reports/:id',
          lazy: async () => ({
            Component: (await import('./pages/reports/ReportDetailPage')).ReportDetailPage,
          }),
        },
        {
          path: 'reports',
          lazy: async () => ({
            Component: (await import('./pages/reports/ReportsPage')).ReportsPage,
          }),
        },
        {
          path: 'car-reviews',
          lazy: async () => ({
            Component: (await import('./pages/car-reviews/CarReviewsPage')).CarReviewsPage,
          }),
        },
        {
          path: 'contests/:id',
          lazy: async () => ({
            Component: (await import('./pages/contests/ContestDetailPage')).ContestDetailPage,
          }),
        },
        {
          path: 'contests',
          lazy: async () => ({
            Component: (await import('./pages/contests/ContestsPage')).ContestsPage,
          }),
        },
        {
          path: 'pricing',
          lazy: async () => ({
            Component: (await import('./pages/pricing/PricingPage')).PricingPage,
          }),
        },
        {
          path: 'wallet',
          lazy: async () => ({
            Component: (await import('./pages/wallet/WalletPage')).WalletPage,
          }),
        },
        {
          path: 'calendar',
          lazy: async () => ({
            Component: (await import('./pages/calendar/CalendarPage')).CalendarPage,
          }),
        },
        {
          path: 'rules',
          lazy: async () => ({
            Component: (await import('./pages/settings/RulesPage')).RulesPage,
          }),
        },
        {
          path: 'settings',
          lazy: async () => ({
            Component: (await import('./pages/settings/SettingsPage')).SettingsPage,
          }),
        },
        {
          path: 'search-flags',
          lazy: async () => ({
            Component: (await import('./pages/search-flags/SearchFlagsPage')).SearchFlagsPage,
          }),
        },
        {
          path: 'sanctions',
          lazy: async () => ({
            Component: (await import('./pages/sanctions/SanctionsPage')).SanctionsPage,
          }),
        },
        {
          path: 'staff',
          lazy: async () => ({
            Component: (await import('./pages/staff/StaffPage')).StaffPage,
          }),
        },
        {
          path: 'stats',
          lazy: async () => ({
            Component: (await import('./pages/stats/StatsPage')).StatsPage,
          }),
        },
        {
          path: 'users/:id',
          lazy: async () => ({
            Component: (await import('./pages/users/UserDetailPage')).UserDetailPage,
          }),
        },
        {
          path: 'users',
          lazy: async () => ({
            Component: (await import('./pages/users/UsersPage')).UsersPage,
          }),
        },
        {
          path: '*',
          lazy: async () => ({
            Component: (await import('./pages/not-found/NotFoundPage')).NotFoundPage,
          }),
        },
      ],
    },
    // The sign-in pages sit outside the Shell: no top bar before anyone is signed in (06 §4.2).
    {
      path: '/login',
      errorElement: <RouteError />,
      lazy: async () => ({ Component: (await import('./pages/login/LoginPage')).LoginPage }),
    },
    {
      path: '/no-access',
      errorElement: <RouteError />,
      lazy: async () => ({
        Component: (await import('./pages/no-access/NoAccessPage')).NoAccessPage,
      }),
    },
    {
      path: '/mfa',
      errorElement: <RouteError />,
      lazy: async () => ({ Component: (await import('./pages/mfa/MfaPage')).MfaPage }),
    },
    {
      path: '/auth/callback',
      errorElement: <RouteError />,
      lazy: async () => ({
        Component: (await import('./pages/auth-callback/AuthCallbackPage')).AuthCallbackPage,
      }),
    },
  ];
}
