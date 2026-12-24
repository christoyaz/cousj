// The console's routes (design 06 §1.3, §3.1): a data router with one lazy chunk per page. A page joins
// only once its build step has merged; until then every path but the shell's own shows "Page not found".
import type { RouteObject } from 'react-router';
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
      lazy: async () => ({ Component: (await import('./pages/login/LoginPage')).LoginPage }),
    },
    {
      path: '/no-access',
      lazy: async () => ({
        Component: (await import('./pages/no-access/NoAccessPage')).NoAccessPage,
      }),
    },
    {
      path: '/mfa',
      lazy: async () => ({ Component: (await import('./pages/mfa/MfaPage')).MfaPage }),
    },
    {
      path: '/auth/callback',
      lazy: async () => ({
        Component: (await import('./pages/auth-callback/AuthCallbackPage')).AuthCallbackPage,
      }),
    },
  ];
}
