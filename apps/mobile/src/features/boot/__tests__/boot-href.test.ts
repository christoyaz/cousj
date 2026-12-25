// The boot gate's routing (05 §3.1, §3.2; M01, M09, M10): the route each boot state lands on, and which paths
// each state may stay on. Stack.Protected has no redirectTo before SDK 58, so the gate falls through to the
// state's first allowed screen (05 §3.1). Route groups do not show in a path: `/privacy/export` is
// (account)/privacy/export.tsx, `/legal/charter` is (public)/legal/[doc].tsx.
import type { BootState } from '../boot-machine';
import { bootHref, isAllowed } from '../boot-href';

const signedOut: BootState = {
  kind: 'signedOut',
  provider: 'keycloak',
  offline: false,
  reason: null,
};
const updateVersion: BootState = { kind: 'updateRequired', reason: 'version' };
const updateMaintenance: BootState = { kind: 'updateRequired', reason: 'maintenance' };
const suspended: BootState = { kind: 'restricted', status: 'suspended' };
const banned: BootState = { kind: 'restricted', status: 'banned' };
const onboarding: BootState = { kind: 'needsOnboarding', offline: false };
const active: BootState = { kind: 'active', offline: false };
const unreachable: BootState = { kind: 'unreachable' };

describe('bootHref: the route each boot state lands on (05 §3.2)', () => {
  it.each<[string, BootState, string | null]>([
    ['signedOut → M02', signedOut, '/welcome'],
    [
      'signedOut offline, session expired → M02',
      { kind: 'signedOut', provider: null, offline: true, reason: 'auth.session_expired' },
      '/welcome',
    ],
    ['updateRequired (version) → M10', updateVersion, '/update-required'],
    ['updateRequired (maintenance) → M10', updateMaintenance, '/update-required'],
    ['restricted (suspended) → M09', suspended, '/restricted'],
    ['restricted (banned) → M09', banned, '/restricted'],
    ['needsOnboarding → M06, the first run', onboarding, '/charter'],
    ['needsOnboarding offline → M06', { kind: 'needsOnboarding', offline: true }, '/charter'],
    ['active → Home', active, '/'],
    ['active offline → Home', { kind: 'active', offline: true }, '/'],
    ["unreachable → no route: M01's splash draws it", unreachable, null],
  ])('%s', (_name, state, href) => {
    expect(bootHref(state)).toBe(href);
  });
});

describe('bootHref: leaving "Before you start" (M06 to M06b)', () => {
  it('an active member still on /charter lands on About you, the page M06 leads to', () => {
    expect(bootHref(active, '/charter')).toBe('/about-you');
    expect(bootHref({ kind: 'active', offline: true }, '/charter')).toBe('/about-you');
  });

  it('an active member anywhere else, or with no path, lands on Home', () => {
    for (const from of [undefined, '/', '/welcome', '/about-you', '/restricted', '/no-such-page']) {
      expect([from, bootHref(active, from)]).toEqual([from, '/']);
    }
  });

  it('no other state looks at the path it is leaving', () => {
    for (const state of [signedOut, updateVersion, suspended, banned, onboarding]) {
      expect(bootHref(state, '/charter')).toBe(bootHref(state));
    }
  });
});

const every: [string, BootState][] = [
  ['signedOut', signedOut],
  ['updateRequired', updateVersion],
  ['restricted', suspended],
  ['needsOnboarding', onboarding],
  ['active', active],
  ['unreachable', unreachable],
];

describe('isAllowed: the guards of 05 §3.1', () => {
  describe('(public) and auth/callback have no guard', () => {
    it.each(every)(
      '%s may open the legal texts, Help, Emergency, the auth callback and the goodbye page',
      (_n, state) => {
        for (const path of [
          '/legal/charter',
          '/legal/privacy_notice',
          '/help',
          '/emergency',
          '/auth/callback',
          '/auth/goodbye',
        ]) {
          expect([path, isAllowed(state, path)]).toEqual([path, true]);
        }
      },
    );
  });

  describe('(account)/privacy/* is guarded by active || restricted', () => {
    const privacy = ['/privacy', '/privacy/consents', '/privacy/export', '/privacy/delete'];

    it.each<[string, BootState]>([
      ['active', active],
      ['restricted (suspended)', suspended],
      ['restricted (banned)', banned],
    ])('%s may open the privacy centre', (_n, state) => {
      for (const path of privacy) expect([path, isAllowed(state, path)]).toEqual([path, true]);
    });

    it.each<[string, BootState]>([
      ['signedOut', signedOut],
      ['updateRequired', updateVersion],
      ['needsOnboarding', onboarding],
      ['unreachable', unreachable],
    ])('%s may not', (_n, state) => {
      for (const path of privacy) expect([path, isAllowed(state, path)]).toEqual([path, false]);
    });
  });

  it('signedOut is sent away from the member and state pages', () => {
    expect(isAllowed(signedOut, '/welcome')).toBe(true);
    for (const path of ['/', '/trips', '/update-required', '/restricted', '/charter', '/driver']) {
      expect([path, isAllowed(signedOut, path)]).toEqual([path, false]);
    }
  });

  it('signedOut may also open About: the version a build shows before anyone signs in (B06)', () => {
    expect(isAllowed(signedOut, '/settings/about')).toBe(true);
    expect(isAllowed(signedOut, '/settings')).toBe(false);
    expect(isAllowed(signedOut, '/settings/about/more')).toBe(false);
  });

  it('updateRequired stays only on M10, for either reason', () => {
    for (const state of [updateVersion, updateMaintenance]) {
      expect(isAllowed(state, '/update-required')).toBe(true);
      for (const path of ['/', '/trips', '/welcome', '/restricted', '/charter']) {
        expect([path, isAllowed(state, path)]).toEqual([path, false]);
      }
    }
  });

  it('restricted stays on M09 and opens no (app) route, deep links included (M09 Accept)', () => {
    for (const state of [suspended, banned]) {
      expect(isAllowed(state, '/restricted')).toBe(true);
      for (const path of [
        '/',
        '/trips',
        '/requests',
        '/chat/c1',
        '/trip/t1',
        '/settings/about',
        '/welcome',
        '/update-required',
        '/charter',
        '/no-such-page',
      ]) {
        expect([path, isAllowed(state, path)]).toEqual([path, false]);
      }
    }
  });

  it("needsOnboarding stays in the first run's pages: the charter, then About you", () => {
    expect(isAllowed(onboarding, '/charter')).toBe(true);
    expect(isAllowed(onboarding, '/about-you')).toBe(true);
    for (const path of ['/', '/trips', '/welcome', '/restricted', '/update-required']) {
      expect([path, isAllowed(onboarding, path)]).toEqual([path, false]);
    }
  });

  it("active opens every (app) route and M68, but not another state's page", () => {
    for (const path of [
      '/',
      '/trips',
      '/requests',
      '/chats',
      '/profile',
      '/notifications',
      '/trip/t1/day',
      '/driver',
      '/settings/about',
      '/no-such-page',
      // M06b: "Before you start" leads an active member to About you, which saves through update_my_profile
      // (an active member only), so the gate lets an active member stay on it.
      '/about-you',
    ]) {
      expect([path, isAllowed(active, path)]).toEqual([path, true]);
    }
    for (const path of ['/welcome', '/update-required', '/restricted', '/charter']) {
      expect([path, isAllowed(active, path)]).toEqual([path, false]);
    }
  });

  it('About you is open to needsOnboarding and active only: no other state may stay on it', () => {
    for (const state of [
      signedOut,
      updateVersion,
      updateMaintenance,
      suspended,
      banned,
      unreachable,
    ]) {
      expect(['/about-you', isAllowed(state, '/about-you')]).toEqual(['/about-you', false]);
    }
  });

  it('unreachable allows only the unguarded paths (the splash draws M01 over the rest)', () => {
    for (const path of ['/', '/welcome', '/trips', '/charter']) {
      expect([path, isAllowed(unreachable, path)]).toEqual([path, false]);
    }
  });

  it('a path that only starts like an allowed one is not allowed', () => {
    expect(isAllowed(signedOut, '/legal')).toBe(false);
    expect(isAllowed(signedOut, '/legalese')).toBe(false);
    expect(isAllowed(signedOut, '/helpdesk')).toBe(false);
    expect(isAllowed(suspended, '/privacy-policy')).toBe(false);
    expect(isAllowed(signedOut, '/welcome/extra')).toBe(false);
  });
});

describe('the deletion-scheduled state (B43; 03 §3.18)', () => {
  const scheduled: BootState = {
    kind: 'deletionScheduled',
    dueAt: '2027-01-03T09:00:00+00:00',
    offline: false,
  };
  const TRIP = 'a2800000-0000-4000-8000-000000000001';

  it('lands on its page', () => {
    expect(bootHref(scheduled)).toBe('/deletion-scheduled');
  });

  it('may stay on its page, the legal texts, help and the day of a trip it still drives, and nowhere else', () => {
    for (const path of [
      '/deletion-scheduled',
      '/legal/privacy_notice',
      '/help',
      '/emergency',
      `/trip/${TRIP}/day`,
      `/trip/${TRIP}/navigate`,
    ]) {
      expect([path, isAllowed(scheduled, path)]).toEqual([path, true]);
    }
    for (const path of [
      '/',
      '/trips',
      '/find',
      '/publish',
      '/chat/abc',
      '/notifications',
      '/profile',
      '/privacy',
      '/privacy/export',
      '/privacy/delete',
      '/restricted',
      '/welcome',
      '/charter',
      `/trip/${TRIP}`,
      `/trip/${TRIP}/edit`,
      `/trip/${TRIP}/passengers`,
      `/trip/${TRIP}/day/extra`,
      `/trip/${TRIP}/day/../edit`,
    ]) {
      expect([path, isAllowed(scheduled, path)]).toEqual([path, false]);
    }
  });

  it('no other state may stay on its page', () => {
    for (const state of [active, suspended, banned, onboarding, signedOut]) {
      expect(isAllowed(state, '/deletion-scheduled')).toBe(false);
    }
  });
});
