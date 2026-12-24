// The boot gate's redirect (05 §3.1: "redirects happen by the guard falling through to the first allowed
// screen"): when the boot state does not allow the current path, it replaces it with the state's route. Run
// with expo-router's renderRouter in a TEST layout (BootProvider with a fake client, BootRedirect, a Slot),
// never the real _layout.tsx, whose hook-up is a follow-up step. The screens draw nothing.
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { act, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { BootProvider, useBoot } from '../BootProvider';
import type { BootState } from '../boot-machine';
import { BootRedirect } from '../BootRedirect';
import {
  accountRow,
  config,
  fakeBootClient,
  memoryStore,
  none,
  ok,
  online,
  present,
  type FakeBootClient,
} from './boot-fakes';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../lib/buildInfo', () => ({
  getBuildInfo: () => ({ version: '1.0.0', build: '7', commit: 'abc1234', environment: 'test' }),
}));

const Blank = () => null;
const DELETING = accountRow({
  deletion_requested_at: '2026-12-24T09:00:00+00:00',
  deletion_due_at: '2027-01-03T09:00:00+00:00',
});
const routes = {
  index: Blank,
  '(auth)/welcome': Blank,
  'update-required': Blank,
  restricted: Blank,
  'deletion-scheduled': Blank,
  '(app)/trip/[tripId]/day': Blank,
  '(app)/trip/[tripId]/edit': Blank,
  '(onboarding)/charter': Blank,
  '(account)/privacy/export': Blank,
  '(public)/legal/[doc]': Blank,
  '(public)/help': Blank,
  '(app)/trips': Blank,
};

/** Every boot state the test layout read, reported after each commit. */
const report = jest.fn((state: BootState | null) => state);
function StateProbe() {
  const { state } = useBoot();
  useEffect(() => {
    report(state);
  }, [state]);
  return null;
}

async function open(fake: FakeBootClient, initialUrl: string) {
  const { store } = memoryStore();
  report.mockClear();
  function TestLayout() {
    return (
      <BootProvider client={fake.client} cache={store}>
        <StateProbe />
        <BootRedirect />
        <Slot />
      </BootProvider>
    );
  }
  const rendered = renderRouter({ _layout: TestLayout, ...routes }, { initialUrl });
  // SDK 57: renderRouter is React Native Testing Library 14's render promise with the router helpers on it,
  // so the promise itself is kept (returned inside an object: an async function would unwrap it).
  await Promise.resolve(rendered);
  return { getPathname: () => rendered.getPathname() };
}

/**
 * Waits for the boot to land on `kind`, then lets any navigation it starts settle. renderRouter turns on Jest's
 * fake timers (expo/expo#46864), so time is advanced, not waited.
 */
async function landed(kind: BootState['kind']) {
  await waitFor(() => expect(report.mock.lastCall?.[0]?.kind).toBe(kind));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(100);
  });
}

describe('BootRedirect: the guard falls through to the state’s route (05 §3.1)', () => {
  it.each<[string, Parameters<typeof fakeBootClient>, string, string]>([
    ['signedOut, from Home → M02', [none, online()], '/', '/welcome'],
    ['signedOut, from a deep link → M02', [none, online()], '/trips', '/welcome'],
    [
      'updateRequired (maintenance) → M10',
      [present, online(accountRow(), config({ 'app.maintenance': true }))],
      '/',
      '/update-required',
    ],
    [
      'restricted, from a deep link into (app) → M09 (M09 Accept)',
      [
        present,
        online(accountRow({ status: 'suspended', suspended_until: '2026-12-20T10:00:00+02:00' })),
      ],
      '/trips',
      '/restricted',
    ],
    [
      'needsOnboarding → the charter',
      [present, online(accountRow({ onboarded: false, onboarded_at: null }))],
      '/',
      '/charter',
    ],
    ['active, on M02 → Home', [present, online()], '/welcome', '/'],
    ...(['/trips', '/', '/privacy/export', '/trip/a2800000/edit'] as const).map(
      (from) =>
        [
          `deletionScheduled, from ${from} → its page (B43)`,
          [present, online(DELETING)],
          from,
          '/deletion-scheduled',
        ] as [string, Parameters<typeof fakeBootClient>, string, string],
    ),
  ])('%s', async (_name, args, from, to) => {
    const rendered = await open(fakeBootClient(...args), from);
    await waitFor(() => expect(rendered.getPathname()).toBe(to));
  });

  it.each<[string, Parameters<typeof fakeBootClient>, BootState['kind'], string]>([
    ['active stays on a tab route', [present, online()], 'active', '/trips'],
    ['signedOut stays on a legal text', [none, online()], 'signedOut', '/legal/charter'],
    ['signedOut stays on Help', [none, online()], 'signedOut', '/help'],
    [
      'deletionScheduled stays on the day of a trip it still drives (B43)',
      [present, online(DELETING)],
      'deletionScheduled',
      '/trip/a2800000/day',
    ],
    [
      'restricted stays on the data export',
      [present, online(accountRow({ status: 'banned' }))],
      'restricted',
      '/privacy/export',
    ],
    [
      'restricted stays on a legal text',
      [present, online(accountRow({ status: 'banned' }))],
      'restricted',
      '/legal/charter',
    ],
  ])('%s', async (_name, args, kind, path) => {
    const rendered = await open(fakeBootClient(...args), path);
    await landed(kind);
    expect(rendered.getPathname()).toBe(path);
  });

  it("unreachable moves nowhere: M01's splash draws it", async () => {
    const fake = fakeBootClient(present, {
      get_public_config: () => Promise.resolve(ok(config())),
      get_my_account_state: () =>
        Promise.resolve({ data: null, error: { message: 'boom' }, status: 500 }),
    });
    const rendered = await open(fake, '/trips');
    await landed('unreachable');
    expect(rendered.getPathname()).toBe('/trips');
  });

  it('a sign-out while on a tab route lands on M02', async () => {
    const fake = fakeBootClient(present, online());
    const rendered = await open(fake, '/trips');
    await landed('active');
    expect(rendered.getPathname()).toBe('/trips');
    fake.session = none;
    await act(() => {
      fake.emit('SIGNED_OUT');
    });
    await waitFor(() => expect(rendered.getPathname()).toBe('/welcome'));
  });
});
