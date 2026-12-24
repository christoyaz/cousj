// The console's routes (design 06 §1.3): a page joins the table once its step has merged, as a lazy chunk.
import { describe, expect, it } from 'vitest';
import { AuthCallbackPage } from './pages/auth-callback/AuthCallbackPage';
import { ContestDetailPage } from './pages/contests/ContestDetailPage';
import { ContestsPage } from './pages/contests/ContestsPage';
import { LoginPage } from './pages/login/LoginPage';
import { MfaPage } from './pages/mfa/MfaPage';
import { NoAccessPage } from './pages/no-access/NoAccessPage';
import { OverviewPage } from './pages/overview/OverviewPage';
import { ReportDetailPage } from './pages/reports/ReportDetailPage';
import { StaffPage } from './pages/staff/StaffPage';
import { UserDetailPage } from './pages/users/UserDetailPage';
import { UsersPage } from './pages/users/UsersPage';
import { createRoutes } from './router';

describe('createRoutes', () => {
  it('has the contests queue under the shell, loaded lazily', async () => {
    const shell = createRoutes('local')[0];
    const contests = shell?.children?.find((route) => route.path === 'contests');
    const lazy = contests?.lazy;
    if (typeof lazy !== 'function') throw new Error('the contests route is not lazy');
    const loaded = await lazy();
    expect(loaded.Component).toBe(ContestsPage);
  });

  it('has one contest under /contests/:id, loaded lazily', async () => {
    const shell = createRoutes('local')[0];
    const lazy = shell?.children?.find((route) => route.path === 'contests/:id')?.lazy;
    if (typeof lazy !== 'function') throw new Error('the contest route is not lazy');
    expect((await lazy()).Component).toBe(ContestDetailPage);
  });

  it('has the Overview as the index under the shell, loaded lazily', async () => {
    const shell = createRoutes('local')[0];
    const index = shell?.children?.find((route) => route.index === true);
    const lazy = index?.lazy;
    if (typeof lazy !== 'function') throw new Error('the Overview route is not lazy');
    expect((await lazy()).Component).toBe(OverviewPage);
  });

  it('has one report under /reports/:id, loaded lazily', async () => {
    const shell = createRoutes('local')[0];
    const lazy = shell?.children?.find((route) => route.path === 'reports/:id')?.lazy;
    if (typeof lazy !== 'function') throw new Error('the report route is not lazy');
    expect((await lazy()).Component).toBe(ReportDetailPage);
  });

  it('has the staff list under /staff, loaded lazily', async () => {
    const shell = createRoutes('local')[0];
    const lazy = shell?.children?.find((route) => route.path === 'staff')?.lazy;
    if (typeof lazy !== 'function') throw new Error('the staff route is not lazy');
    expect((await lazy()).Component).toBe(StaffPage);
  });

  it('has the member search under /users, loaded lazily', async () => {
    const shell = createRoutes('local')[0];
    const lazy = shell?.children?.find((route) => route.path === 'users')?.lazy;
    if (typeof lazy !== 'function') throw new Error('the users route is not lazy');
    expect((await lazy()).Component).toBe(UsersPage);
  });

  it('has the member page under /users/:id, loaded lazily', async () => {
    const shell = createRoutes('local')[0];
    const lazy = shell?.children?.find((route) => route.path === 'users/:id')?.lazy;
    if (typeof lazy !== 'function') throw new Error('the member route is not lazy');
    expect((await lazy()).Component).toBe(UserDetailPage);
  });

  it.each([
    ['/login', LoginPage],
    ['/auth/callback', AuthCallbackPage],
    ['/no-access', NoAccessPage],
    ['/mfa', MfaPage],
  ])('has %s outside the shell, loaded lazily', async (path, page) => {
    const route = createRoutes('local').find((candidate) => candidate.path === path);
    if (typeof route?.lazy !== 'function') throw new Error(`${path} is not a lazy route`);
    expect((await route.lazy()).Component).toBe(page);
  });
});
