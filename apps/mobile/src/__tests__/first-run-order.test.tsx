// The first run, the app opened again before "Before you start" was finished (05 §3.1, §6.1; B24). Home is
// mounted under M01's splash (BootCover) and reads the profile there: when that answer comes before
// get_my_account_state, Home must still not send the member to About you. Real root layout, gate, hook and
// pages; the client is a fake. Fictitious data.
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import AboutYou from '../app/(onboarding)/about-you';
import Charter from '../app/(onboarding)/charter';
import RootLayout from '../app/_layout';
import { config, fakeBootClient, present } from '../features/boot/__tests__/boot-fakes';
import { useAboutYouRequired } from '../features/home/about-you-required';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../lib/buildInfo', () => ({
  getBuildInfo: () => ({ version: '1.0.0', build: '7', commit: 'abc1234', environment: 'test' }),
}));

const CAMPUS_ID = '7c000000-0000-4000-8000-000000000001';
const mockDelay: Record<string, number> = {};
let mockOnboarded = false;
const mockSaves: string[] = [];

function mockAnswer(name: string): { data: unknown; error: unknown; status: number } {
  const ok = (data: unknown) => ({ data, error: null, status: 200 });
  switch (name) {
    case 'get_public_config':
      return ok(config());
    case 'get_my_account_state':
      return ok({
        status: 'active',
        suspended_until: null,
        status_changed_at: '2026-11-30T08:00:00+00:00',
        onboarded: mockOnboarded,
        onboarded_at: mockOnboarded ? '2026-11-30T08:05:00+00:00' : null,
        age_confirmed: mockOnboarded,
        documents_awaiting: mockOnboarded ? [] : [{ kind: 'charter', version: 'charter@v1' }],
        driver_attested: false,
        locale: 'en',
        accept_invites: true,
        deletion_requested_at: null,
      });
    case 'get_legal_document':
      return ok({
        kind: 'charter',
        version: 'charter@v1',
        title: 'Fixture charter v1',
        body_md: 'Fixture charter point one.',
        published_at: '2026-11-28T10:00:00+00:00',
      });
    case 'get_my_profile':
      return ok({
        id: '5b000000-0000-4000-8000-000000000001',
        first_name: 'Yara',
        last_name: 'Rizk',
        email: 'yara.rizk@net.demo.usj.test',
        verified: false,
        faculty: null,
        home_campus_id: null,
        is_demo: false,
      });
    case 'list_faculties':
      return ok([{ code: 'FTEST', name: 'Faculty of Testing', kind: 'faculty', campus_id: null }]);
    case 'update_my_profile':
      mockSaves.push(name);
      // assert_active_member's refusal of a member who has not finished "Before you start".
      return {
        data: null,
        error: {
          code: 'PT403',
          message: 'account_inactive',
          details: '{"reason":"onboarding_incomplete"}',
          hint: 'errors.account_inactive',
        },
        status: 403,
      };
    default:
      throw new Error(`unexpected ${name}`);
  }
}
const mockLater = (name: string) =>
  new Promise((resolve) => setTimeout(() => resolve(mockAnswer(name)), mockDelay[name] ?? 10));
const mockGateAuth = fakeBootClient(present).client.auth;
jest.mock('../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => ({ abortSignal: () => mockLater(name) }),
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        abortSignal: () =>
          Promise.resolve({
            data: [
              {
                id: CAMPUS_ID,
                code: 'CTA',
                name: 'Campus One',
                short_name: 'One',
                aliases: [],
                address: 'Fixture road',
                sort: 1,
              },
            ],
            error: null,
            status: 200,
          }),
      };
      return chain;
    },
    auth: mockGateAuth,
  }),
}));

/** Home, with the one thing of it that matters here. */
function Home() {
  useAboutYouRequired();
  return null;
}

async function open(initialUrl: string) {
  const rendered = renderRouter(
    {
      _layout: RootLayout,
      index: Home,
      '(onboarding)/charter': Charter,
      '(onboarding)/about-you': AboutYou,
    },
    { initialUrl },
  );
  await Promise.resolve(rendered);
  await settle();
  return { getPathname: () => rendered.getPathname() };
}
/** In small steps: one long act() would hold every render back to its end and turn the order of the answers around. */
const settle = async () => {
  for (let step = 0; step < 150; step += 1) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10);
    });
  }
};

beforeEach(() => {
  for (const name of Object.keys(mockDelay)) delete mockDelay[name];
  mockSaves.length = 0;
  mockOnboarded = false;
});

describe('the first run, the app opened again before "Before you start" was finished', () => {
  it('the account state answers first: "Before you start"', async () => {
    mockDelay.get_my_profile = 1000;
    const rendered = await open('/');
    expect(rendered.getPathname()).toBe('/charter');
  });

  it('the profile answers first: still "Before you start", never About you', async () => {
    mockDelay.get_my_account_state = 200;
    const rendered = await open('/');
    expect(rendered.getPathname()).toBe('/charter');
  });

  it('About you refused with account_inactive runs the gate again, which leads to "Before you start"', async () => {
    mockOnboarded = true;
    const rendered = await open('/about-you');
    // A newer charter was published meanwhile (02 §5.2 clears the stamp).
    mockOnboarded = false;
    await fireEvent.press(await screen.findByTestId('about-you-faculty-field'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Faculty of Testing' }));
    await fireEvent.press(screen.getByTestId('about-you-campus-field'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Campus One' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await settle();
    expect(mockSaves).toHaveLength(1);
    expect(rendered.getPathname()).toBe('/charter');
  });
});
