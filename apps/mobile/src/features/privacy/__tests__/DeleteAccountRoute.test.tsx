// M61's route (05 §3.2 `(account)/privacy/delete`; B43): reads the member's e-mail (get_my_profile) and what still
// runs (get_deletion_blockers), asks for the deletion through the flow of delete-account.ts when the typed e-mail
// matches, and moves to the goodbye page once it was scheduled. A refusal says why in a snackbar and the member
// can press again; backing out of the sign-in says nothing. lib/supabase and the flow's ports are fakes; the data
// is fictitious.
import type { DeletionRequest, RpcError, RpcResult } from '@cousj/api-client';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import type { StepUpResult } from '../delete-account';
import { DeleteAccountRoute } from '../screens/DeleteAccountRoute';

const EMAIL = 'maya.khoury@net.demo.usj.test';
const TRIP = 'a2800000-0000-4000-8000-000000000001';
const PROFILE = {
  id: '5b000000-0000-4000-8000-000000000001',
  first_name: 'Maya',
  last_name: 'Khoury',
  email: EMAIL,
  verified: false,
  faculty: null,
  home_campus_id: null,
  is_demo: false,
};
const DUE = '2027-01-03T09:00:00+00:00';

let mockBlockers: unknown[];
let mockProfileError: boolean;
let mockBlockersError: boolean;
const mockRpc = jest.fn((name: string) => ({
  abortSignal: () =>
    Promise.resolve(
      name === 'get_my_profile'
        ? mockProfileError
          ? { data: null, error: { message: 'down' }, status: 503 }
          : { data: PROFILE, error: null, status: 200 }
        : name === 'get_deletion_blockers' && mockBlockersError
          ? { data: null, error: { message: 'down' }, status: 503 }
          : { data: mockBlockers, error: null, status: 200 },
    ),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({ rpc: (name: string) => mockRpc(name) }),
}));

const mockRequest = jest.fn<Promise<RpcResult<DeletionRequest>>, []>();
const mockStepUp = jest.fn<Promise<StepUpResult>, []>();
const mockWipe = jest.fn<Promise<void>, []>();
const mockMakeDeps = jest.fn((shown: () => string | null) => ({
  shown,
  request: mockRequest,
  stepUp: mockStepUp,
  wipe: mockWipe,
}));
jest.mock('../delete-account-ports', () => ({
  deleteAccountDeps: (shown: () => string | null) => mockMakeDeps(shown),
}));

const mockReplace = jest.fn<undefined, [unknown]>();
const mockPush = jest.fn<undefined, [string]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({
    push: mockPush,
    back: jest.fn(),
    replace: mockReplace,
    canGoBack: () => true,
  }),
}));

const scheduled: RpcResult<DeletionRequest> = {
  data: { requestedAt: '2026-12-24T09:00:00+00:00', dueAt: DUE, blockers: [] },
  error: null,
};
const refused = (
  code: RpcError['code'],
  params: RpcError['params'] = {},
): RpcResult<DeletionRequest> => ({
  data: null,
  error: { code, params, hint: null },
});

beforeEach(() => {
  mockBlockers = [];
  mockProfileError = false;
  mockBlockersError = false;
  mockRpc.mockClear();
  mockRequest.mockReset();
  mockMakeDeps.mockClear();
  mockStepUp.mockReset();
  mockWipe.mockReset().mockResolvedValue(undefined);
  mockReplace.mockClear();
  mockPush.mockClear();
});

async function typedAndReady() {
  await renderWithI18n(<DeleteAccountRoute />);
  const field = await screen.findByLabelText('Type your USJ e-mail to confirm');
  await fireEvent.changeText(field, EMAIL.toUpperCase());
  return screen.getByRole('button', { name: 'Delete my account' });
}

describe('DeleteAccountRoute (M61)', () => {
  it('shows what still runs, and keeps the button off until the e-mail is typed', async () => {
    mockBlockers = [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }];
    await renderWithI18n(<DeleteAccountRoute />);
    expect(await screen.findByText(/A trip you are on is in progress/u)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeDisabled();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('asks for the deletion and moves to the goodbye page with the due date', async () => {
    mockRequest.mockResolvedValue(scheduled);
    const button = await typedAndReady();
    await fireEvent.press(button);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/auth/goodbye', params: { due: DUE } });
    expect(mockWipe).toHaveBeenCalledTimes(1);
  });

  it('signs the member in again when asked to, then asks again', async () => {
    mockRequest.mockResolvedValueOnce(refused('reauth_required')).mockResolvedValueOnce(scheduled);
    mockStepUp.mockResolvedValue({ kind: 'signedIn' });
    await fireEvent.press(await typedAndReady());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    expect(mockStepUp).toHaveBeenCalledTimes(1);
    expect(mockRequest).toHaveBeenCalledTimes(2);
  });

  it('holds one set of ports for the whole visit, so a press after a refusal asks again for the account the page shows', async () => {
    mockRequest.mockResolvedValue(refused('invalid_state', { reason: 'seat_appeared' }));
    const button = await typedAndReady();
    await fireEvent.press(button);
    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(1));
    const calls = mockMakeDeps.mock.calls.length;
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(2));
    expect(mockMakeDeps).toHaveBeenCalledTimes(calls);
    // and they ask only for the account whose e-mail the page shows
    expect(mockMakeDeps.mock.calls.at(-1)?.[0]()).toBe(PROFILE.id);
  });

  it('says in plain words that one of the rides changed, and lets the member press again', async () => {
    mockRequest.mockResolvedValue(refused('invalid_state', { reason: 'seat_appeared' }));
    await fireEvent.press(await typedAndReady());
    expect(
      await screen.findByText(
        'One of your rides just changed, so nothing was deleted. Press Delete my account again.',
      ),
    ).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockWipe).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Delete my account' })).toBeEnabled(),
    );
  });

  it('says nothing when the member backs out of the sign-in, and nothing is wiped', async () => {
    mockRequest.mockResolvedValue(refused('reauth_required'));
    mockStepUp.mockResolvedValue({ kind: 'cancelled' });
    await fireEvent.press(await typedAndReady());
    await waitFor(() => expect(mockStepUp).toHaveBeenCalledTimes(1));
    await act(() => Promise.resolve());
    expect(screen.queryByText(/We could not confirm/u)).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockWipe).not.toHaveBeenCalled();
  });

  it('says it was another account, asks nothing for it, and signs out only on the button', async () => {
    mockRequest.mockResolvedValue(refused('reauth_required'));
    mockStepUp.mockResolvedValue({ kind: 'differentAccount' });
    await fireEvent.press(await typedAndReady());
    expect(
      await screen.findByText(/That was a different account, so nothing was changed\./u),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText('Type your USJ e-mail to confirm')).toBeNull();
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockWipe).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(mockWipe).toHaveBeenCalledTimes(1));
  });

  it('wipes this phone before it moves to the goodbye page', async () => {
    const order: string[] = [];
    mockRequest.mockResolvedValue(scheduled);
    mockWipe.mockImplementation(() => {
      order.push('wipe');
      return Promise.resolve();
    });
    mockReplace.mockImplementation(() => {
      order.push('replace');
      return undefined;
    });
    await fireEvent.press(await typedAndReady());
    await waitFor(() => expect(order).toEqual(['wipe', 'replace']));
    mockReplace.mockReset();
  });

  it('runs one deletion at a time, even when the member leaves the page and opens it again', async () => {
    let release: (answer: RpcResult<DeletionRequest>) => void = () => undefined;
    mockRequest.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const first = await renderWithI18n(<DeleteAccountRoute />);
    await fireEvent.changeText(
      await screen.findByLabelText('Type your USJ e-mail to confirm'),
      EMAIL,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(1));
    await first.unmount();
    await renderWithI18n(<DeleteAccountRoute />);
    await fireEvent.changeText(
      await screen.findByLabelText('Type your USJ e-mail to confirm'),
      EMAIL,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
    await act(() => Promise.resolve());
    expect(mockRequest).toHaveBeenCalledTimes(1);
    release(scheduled);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
  });

  it('still offers the deletion when what still runs cannot be read (it is information, S0-143)', async () => {
    mockBlockersError = true;
    mockRequest.mockResolvedValue(scheduled);
    await fireEvent.press(await typedAndReady());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
  });

  it('says the sign-in failed when it did', async () => {
    mockRequest.mockResolvedValue(refused('reauth_required'));
    mockStepUp.mockResolvedValue({
      kind: 'failed',
      error: { code: 'network', params: {}, hint: null, status: 0 },
    });
    await fireEvent.press(await typedAndReady());
    expect(await screen.findByText('We could not confirm it is you. Try again.')).toBeOnTheScreen();
  });

  it('shows the mapped line for any other refusal', async () => {
    mockRequest.mockResolvedValue(refused('last_admin'));
    await fireEvent.press(await typedAndReady());
    expect(await screen.findByText('CoUSJ must keep at least one admin.')).toBeOnTheScreen();
  });

  it('shows S-ERR when the e-mail cannot be read, and reads again on Try again', async () => {
    mockProfileError = true;
    await renderWithI18n(<DeleteAccountRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(mockRpc.mock.calls.filter(([n]) => n === 'get_my_profile').length).toBeGreaterThan(1),
    );
  });
});
