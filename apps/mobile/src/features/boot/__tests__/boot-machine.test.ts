// The boot state machine (05 §6.1, MOB-02; M01, M09, M10): pure logic, from what the app knows at start to
// the first screen. No screen here: the routes that show each state come with B08b.
import { decideBoot, isBelow, type BootInput } from '../boot-machine';

const config = {
  provider: 'keycloak' as const,
  minVersion: { android: '1.2.0', ios: '1.1.0' },
  maintenance: false,
  supportEmail: null,
};
const member = { status: 'active' as const, onboarded: true };
const base: BootInput = {
  session: 'present',
  online: true,
  config,
  account: member,
  build: { platform: 'android', version: '1.2.0' },
};

describe('decideBoot (05 §6.1)', () => {
  it('sends a member with a session, a current build and a finished first run to the tabs', () => {
    expect(decideBoot(base)).toEqual({ kind: 'active', offline: false });
  });

  it('sends a visitor without a session to the sign-in page, with the provider from get_public_config()', () => {
    expect(decideBoot({ ...base, session: 'none', account: null })).toEqual({
      kind: 'signedOut',
      provider: 'keycloak',
      offline: false,
      reason: null,
    });
    expect(
      decideBoot({
        ...base,
        session: 'none',
        account: null,
        config: { ...config, provider: 'azure' },
      }),
    ).toMatchObject({ kind: 'signedOut', provider: 'azure' });
  });

  it('says the session ended when its refresh failed (M01: auth.session_expired)', () => {
    expect(decideBoot({ ...base, session: 'expired', account: null })).toEqual({
      kind: 'signedOut',
      provider: 'keycloak',
      offline: false,
      reason: 'auth.session_expired',
    });
  });

  it('shows the sign-in page offline, sign-in disabled, when there is no session and no network (M01)', () => {
    expect(
      decideBoot({ ...base, session: 'none', online: false, config: null, account: null }),
    ).toEqual({
      kind: 'signedOut',
      provider: null,
      offline: true,
      reason: null,
    });
  });

  it('shows "We can\'t reach CoUSJ" when the server does not answer while the phone is online (M01)', () => {
    expect(decideBoot({ ...base, session: 'none', config: null, account: null })).toEqual({
      kind: 'unreachable',
    });
    expect(decideBoot({ ...base, config: null })).toEqual({ kind: 'unreachable' });
    expect(decideBoot({ ...base, account: null })).toEqual({ kind: 'unreachable' });
  });

  it('asks for an update when the build is below app.min_version for its platform (M10)', () => {
    expect(decideBoot({ ...base, build: { platform: 'android', version: '1.1.9' } })).toEqual({
      kind: 'updateRequired',
      reason: 'version',
    });
    expect(decideBoot({ ...base, build: { platform: 'ios', version: '1.1.0' } })).toEqual({
      kind: 'active',
      offline: false,
    });
  });

  it('shows maintenance when app.maintenance is on (M10), before any account check', () => {
    expect(
      decideBoot({
        ...base,
        config: { ...config, maintenance: true },
        account: { status: 'banned', onboarded: false },
      }),
    ).toEqual({ kind: 'updateRequired', reason: 'maintenance' });
  });

  it('keeps a suspended or banned member on the restricted page (M09)', () => {
    expect(decideBoot({ ...base, account: { status: 'suspended', onboarded: true } })).toEqual({
      kind: 'restricted',
      status: 'suspended',
    });
    expect(decideBoot({ ...base, account: { status: 'banned', onboarded: false } })).toEqual({
      kind: 'restricted',
      status: 'banned',
    });
  });

  it('shows the deletion-scheduled page first, whatever else the account is (B43)', () => {
    const dueAt = '2027-01-03T09:00:00+00:00';
    for (const account of [
      { status: 'active' as const, onboarded: true },
      { status: 'active' as const, onboarded: false },
      { status: 'suspended' as const, onboarded: true },
      { status: 'banned' as const, onboarded: true },
    ]) {
      expect(decideBoot({ ...base, account: { ...account, deletionDueAt: dueAt } })).toEqual({
        kind: 'deletionScheduled',
        dueAt,
        offline: false,
      });
    }
  });

  it('asks for an update or says maintenance before the deletion-scheduled page, online (B43)', () => {
    const account = {
      status: 'active' as const,
      onboarded: true,
      deletionDueAt: '2027-01-03T09:00:00+00:00',
    };
    expect(decideBoot({ ...base, config: { ...config, maintenance: true }, account })).toEqual({
      kind: 'updateRequired',
      reason: 'maintenance',
    });
    expect(
      decideBoot({
        ...base,
        build: { version: '0.0.1', platform: base.build.platform },
        account,
      }),
    ).toEqual({ kind: 'updateRequired', reason: 'version' });
  });

  it('keeps the deletion-scheduled page offline, from the cached date (B43)', () => {
    const dueAt = '2027-01-03T09:00:00+00:00';
    expect(
      decideBoot({
        ...base,
        online: false,
        config: null,
        account: { status: 'active', onboarded: true, deletionDueAt: dueAt },
      }),
    ).toEqual({ kind: 'deletionScheduled', dueAt, offline: true });
  });

  it('a member with no scheduled deletion is routed as before', () => {
    expect(decideBoot({ ...base, account: { ...member, deletionDueAt: null } })).toEqual({
      kind: 'active',
      offline: false,
    });
  });

  it('sends a member who has not finished the first run to onboarding', () => {
    expect(decideBoot({ ...base, account: { status: 'active', onboarded: false } })).toEqual({
      kind: 'needsOnboarding',
      offline: false,
    });
  });

  it('enters the app offline from the last account_state_cache when there is a session and no network', () => {
    const offline = { ...base, online: false, config: null };
    expect(decideBoot(offline)).toEqual({ kind: 'active', offline: true });
    expect(decideBoot({ ...offline, account: { status: 'active', onboarded: false } })).toEqual({
      kind: 'needsOnboarding',
      offline: true,
    });
    expect(decideBoot({ ...offline, account: { status: 'suspended', onboarded: true } })).toEqual({
      kind: 'restricted',
      status: 'suspended',
    });
  });

  it('lets no one in offline without a cached account state: Try again instead', () => {
    expect(decideBoot({ ...base, online: false, config: null, account: null })).toEqual({
      kind: 'unreachable',
    });
  });
});

describe('isBelow: the version check of app.min_version', () => {
  it('compares dotted versions number by number', () => {
    expect(isBelow('1.2.0', '1.10.0')).toBe(true);
    expect(isBelow('1.10.0', '1.2.0')).toBe(false);
    expect(isBelow('1.2.0', '1.2.0')).toBe(false);
    expect(isBelow('1.2', '1.2.1')).toBe(true);
    expect(isBelow('2.0.0', '0.0.0')).toBe(false);
  });

  it('treats a version it cannot read as too old', () => {
    expect(isBelow('unknown', '0.0.0')).toBe(true);
    expect(isBelow('1.0.0-beta', '1.0.0')).toBe(true);
  });
});
