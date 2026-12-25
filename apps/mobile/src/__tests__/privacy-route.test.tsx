// The privacy routes (05 §3.2 `(account)/privacy/…`; B43, the small privacy page): the real route files resolve
// `/privacy` to M58, `/privacy/what-we-keep` to its list and `/privacy/consents` to M59. An active member reaches them, and so does a
// suspended one, whom the gate keeps on M09 and the privacy pages (05 §3.1). lib/supabase is a fake.
import { renderRouter, fireEvent, screen } from 'expo-router/testing-library';
import PrivacyCentre from '../app/(account)/privacy/index';
import Consents from '../app/(account)/privacy/consents';
import WhatWeKeep from '../app/(account)/privacy/what-we-keep';
import NotFound from '../app/+not-found';
import RootLayout from '../app/_layout';
import {
  accountRow,
  config,
  fakeBootClient,
  ok,
  present,
} from '../features/boot/__tests__/boot-fakes';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../lib/buildInfo', () => ({
  getBuildInfo: () => ({ version: '1.0.0', build: '7', commit: 'abc1234', environment: 'test' }),
}));

type Answer = { data: unknown; error: unknown; status: number };
let mockStatus = 'active';
let mockSummaryOffline = false;

function mockAnswer(name: string): Answer {
  switch (name) {
    case 'get_public_config':
      return ok(config({ 'support.contact_email': 'privacy@demo.usj.test' }));
    case 'get_my_account_state':
      return ok(
        accountRow(
          mockStatus === 'active'
            ? {}
            : { status: mockStatus, suspended_until: '2099-01-01T00:00:00+02:00' },
        ),
      );
    case 'list_my_consents':
      return ok([]);
    case 'get_privacy_summary':
      if (mockSummaryOffline) {
        return { data: null, error: { message: 'Failed to fetch' }, status: 0 };
      }
      return ok({ trips_months: 12, chats_read_only_hours: 168, chats_delete_days: 30 });
    default:
      throw new Error(`unexpected ${name}`);
  }
}

const mockGateAuth = fakeBootClient(present).client.auth;
jest.mock('../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => ({ abortSignal: () => Promise.resolve(mockAnswer(name)) }),
    auth: { ...mockGateAuth, signOut: () => Promise.resolve({ error: null }) },
  }),
}));

function Home() {
  return null;
}
function Restricted() {
  return null;
}

const ROUTES = {
  _layout: RootLayout,
  index: Home,
  restricted: Restricted,
  '(account)/privacy/index': PrivacyCentre,
  '(account)/privacy/what-we-keep': WhatWeKeep,
  '(account)/privacy/consents': Consents,
  '+not-found': NotFound,
};

beforeEach(() => {
  mockStatus = 'active';
  mockSummaryOffline = false;
});

describe('the privacy routes (05 §3.2, M58)', () => {
  it('/privacy is M58, with the contact row once the config is read', async () => {
    const rendered = renderRouter(ROUTES, { initialUrl: '/privacy' });
    await Promise.resolve(rendered);
    expect(await screen.findByRole('header', { name: 'Privacy centre' })).toBeOnTheScreen();
    expect(
      await screen.findByRole('button', { name: 'Contact the data-protection contact' }),
    ).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/privacy');
  });

  it('/privacy/what-we-keep is its list', async () => {
    const rendered = renderRouter(ROUTES, { initialUrl: '/privacy/what-we-keep' });
    await Promise.resolve(rendered);
    expect(
      await screen.findByRole('header', { name: 'What CoUSJ keeps about you' }),
    ).toBeOnTheScreen();
    expect(
      await screen.findByLabelText(
        'Trips and bookings, Kept without your name after 12 months, unless a report or disagreement is linked to the trip. Some other records can still name you.',
      ),
    ).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/privacy/what-we-keep');
  });

  it('the list says it cannot load, and Try again reads the times', async () => {
    mockSummaryOffline = true;
    const rendered = renderRouter(ROUTES, { initialUrl: '/privacy/what-we-keep' });
    await Promise.resolve(rendered);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByText('Trips and bookings')).not.toBeOnTheScreen();
    mockSummaryOffline = false;
    await fireEvent.press(retry);
    expect(await screen.findByText('Trips and bookings')).toBeOnTheScreen();
  });

  it('/privacy/consents is M59', async () => {
    const rendered = renderRouter(ROUTES, { initialUrl: '/privacy/consents' });
    await Promise.resolve(rendered);
    expect(await screen.findByRole('header', { name: 'Consents' })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/privacy/consents');
  });

  it('a suspended member may stay on the privacy pages', async () => {
    mockStatus = 'suspended';
    const rendered = renderRouter(ROUTES, { initialUrl: '/privacy' });
    await Promise.resolve(rendered);
    expect(await screen.findByRole('header', { name: 'Privacy centre' })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/privacy');
  });

  it('a suspended member may open the Consents page', async () => {
    mockStatus = 'suspended';
    const rendered = renderRouter(ROUTES, { initialUrl: '/privacy/consents' });
    await Promise.resolve(rendered);
    expect(await screen.findByRole('header', { name: 'Consents' })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/privacy/consents');
  });
});
