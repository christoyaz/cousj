// "Before you start" and "Before you drive" under the real boot gate (05 §4.1, §4.4, §6.1; B24): BootProvider and
// BootRedirect, on one fake client that answers as postgrest-js does. Fictitious data.
import { act, fireEvent, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { setConnection } from '../../../lib/connection';
import { renderWithI18n } from '../../../test/render';
import { BootProvider, BootRedirect } from '../../boot';
import {
  accountRow,
  config,
  memoryStore,
  noNetwork,
  ok,
  present,
  type Answer,
} from '../../boot/__tests__/boot-fakes';
import { CharterRoute } from '../screens/CharterRoute';
import { DriverRoute } from '../screens/DriverRoute';

const mockCalls: string[] = [];
let mockAnswer: (name: string, args: unknown) => Answer;
const mockClient = {
  rpc: (name: string, args?: unknown) => ({
    abortSignal: () => {
      mockCalls.push(name);
      return Promise.resolve(mockAnswer(name, args));
    },
  }),
  auth: {
    getSession: () => Promise.resolve(mockSession),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
  },
};
const mockSession = present;
let mockPath = '/';
const mockReplace = jest.fn<undefined, [string]>();
const mockBack = jest.fn<undefined, []>();

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => mockClient }));
// The gate compares the build's version with app.min_version: a good build.
jest.mock('../../../lib/buildInfo', () => ({
  ...jest.requireActual<object>('../../../lib/buildInfo'),
  getBuildInfo: () => ({ version: '1.0.0' }),
}));
jest.mock('../../home', () => ({ showHowItWorksOnce: () => undefined }));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  usePathname: () => mockPath,
  useRouter: () => ({
    replace: mockReplace,
    back: mockBack,
    push: () => undefined,
    canGoBack: () => true,
  }),
}));

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await act(() => Promise.resolve());
};
const V = { charter: 'charter@v1', privacy_notice: 'privacy_notice@v1' };
const awaited = accountRow({
  onboarded: false,
  onboarded_at: null,
  age_confirmed: false,
  documents_awaiting: [
    { kind: 'charter', version: V.charter },
    { kind: 'privacy_notice', version: V.privacy_notice },
  ],
});

async function underTheGate(page: ReactElement, path: string) {
  mockPath = path;
  await renderWithI18n(
    <BootProvider client={mockClient} cache={memoryStore().store}>
      <BootRedirect />
      {page}
    </BootProvider>,
  );
  await flush();
}

let account: Answer;
let attest: Answer;
let network = true;
beforeEach(() => {
  mockCalls.length = 0;
  mockReplace.mockClear();
  mockBack.mockClear();
  network = true;
  account = ok(accountRow());
  attest = ok({ driver_attested: true, valid_until: '2027-12-03T10:00:00+00:00' });
  mockAnswer = (name, args) => {
    if (!network) return noNetwork;
    const { p_kind: kind = 'charter' } = (args ?? {}) as { p_kind?: keyof typeof V };
    switch (name) {
      case 'get_public_config':
        return ok(config());
      case 'get_my_account_state':
        return account;
      case 'get_legal_document':
        return ok({
          kind,
          version: V[kind],
          title: `Fixture ${kind}`,
          body_md: 'Fixture line.',
          published_at: '2026-11-28T10:00:00+00:00',
        });
      case 'accept_legal_document':
        return ok({ kind, version: V[kind], onboarded: false });
      case 'confirm_age_18':
        // The network goes right after the server recorded the last of the three.
        if (dropAfterLast) network = false;
        else account = ok(accountRow());
        return ok({ age_confirmed: true, onboarded: true });
      case 'attest_driver':
        return attest;
      default:
        throw new Error(`unexpected ${name}`);
    }
  };
});
let dropAfterLast = false;
afterEach(async () => {
  dropAfterLast = false;
  await act(() => setConnection({ offline: false }));
});

const press = async (role: 'checkbox' | 'button', name: string) => {
  await fireEvent.press(screen.getByRole(role, { name }));
  await flush();
};
const acceptAll = async () => {
  account = ok(awaited);
  await underTheGate(<CharterRoute />, '/charter');
  await press('checkbox', 'I accept the terms and conditions');
  await press('checkbox', "I'm 18 or older");
  await press('button', 'Continue');
  expect(mockCalls).toContain('confirm_age_18');
};
const refuse = (status: number, reason: string): Answer => ({
  data: null,
  error: {
    code: `PT${String(status)}`,
    message: 'account_inactive',
    details: JSON.stringify({ reason }),
  },
  status,
});
const confirmDrive = async () => {
  await press('checkbox', 'I hold a valid driving licence');
  await press('checkbox', 'The car I drive is insured');
  await press('button', 'Confirm');
  expect(mockCalls).toContain('attest_driver');
};

describe('Before you start under the real gate', () => {
  it('Continue goes on to About you', async () => {
    await acceptAll();
    expect(mockReplace).toHaveBeenCalledWith('/about-you');
  });

  it('accepted, then no network for the boot check: the page says why it did not move on (05 §4.4 network)', async () => {
    dropAfterLast = true;
    await acceptAll();
    // The member is left on the page, its boxes ticked and Continue live again.
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
    expect(screen.getByText('No connection. Check your network and try again.')).toBeOnTheScreen();
  });

  it('offline, the page says so before Continue is pressed (05 §4.1 S-OFF)', async () => {
    account = ok(awaited);
    await underTheGate(<CharterRoute />, '/charter');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeOnTheScreen();
    await act(() => setConnection({ offline: true }));
    expect(screen.getByText(/You're offline\./)).toBeOnTheScreen();
  });
});

describe('Before you drive under the real gate', () => {
  it('Confirm goes back to the trip being written', async () => {
    await underTheGate(<DriverRoute />, '/driver');
    await confirmDrive();
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('suspended meanwhile, Confirm leads to the suspended page (05 §4.1 S-RESTRICT, §4.4, §6.1)', async () => {
    await underTheGate(<DriverRoute />, '/driver');
    attest = refuse(403, 'suspended');
    account = ok(accountRow({ status: 'suspended', suspended_until: '2026-12-31T10:00:00+00:00' }));
    await confirmDrive();
    expect(mockReplace).toHaveBeenCalledWith('/restricted');
  });

  it('a newer charter meanwhile, Confirm leads to Before you start (05 §4.4 onboarding_incomplete)', async () => {
    await underTheGate(<DriverRoute />, '/driver');
    attest = refuse(403, 'onboarding_incomplete');
    account = ok(awaited);
    await confirmDrive();
    expect(mockReplace).toHaveBeenCalledWith('/charter');
  });

  it('refused, but the account reads active: the page stays and shows the refusal', async () => {
    await underTheGate(<DriverRoute />, '/driver');
    attest = refuse(403, 'suspended');
    await confirmDrive();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
    expect(screen.getByTestId('driver-refusal')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
  });

  it('offline, the page says so before Confirm is pressed (05 §4.1 S-OFF)', async () => {
    await underTheGate(<DriverRoute />, '/driver');
    await act(() => setConnection({ offline: true }));
    expect(screen.getByText(/You're offline\./)).toBeOnTheScreen();
  });
});
