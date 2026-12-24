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
const mockRpc = jest.fn((name: string) => ({
  abortSignal: () =>
    Promise.resolve(
      name === 'get_my_profile'
        ? mockProfileError
          ? { data: null, error: { message: 'down' }, status: 503 }
          : { data: PROFILE, error: null, status: 200 }
        : { data: mockBlockers, error: null, status: 200 },
    ),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({ rpc: (name: string) => mockRpc(name) }),
}));

const mockRequest = jest.fn<Promise<RpcResult<DeletionRequest>>, []>();
const mockStepUp = jest.fn<Promise<StepUpResult>, []>();
const mockWipe = jest.fn<Promise<void>, []>();
jest.mock('../delete-account-ports', () => ({
  deleteAccountDeps: () => ({ request: mockRequest, stepUp: mockStepUp, wipe: mockWipe }),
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
  mockRpc.mockClear();
  mockRequest.mockReset();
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
    expect(await screen.findByText(/A trip you are driving is in progress/u)).toBeOnTheScreen();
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

  it('says in plain words that a passenger just joined, and lets the member press again', async () => {
    mockRequest.mockResolvedValue(refused('invalid_state', { reason: 'seat_appeared' }));
    await fireEvent.press(await typedAndReady());
    expect(
      await screen.findByText(
        'A passenger just joined one of your trips, so nothing was changed. Press Delete my account again.',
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

  it('says the sign-in failed when it did', async () => {
    mockRequest.mockResolvedValue(refused('reauth_required'));
    mockStepUp.mockResolvedValue({
      kind: 'failed',
      error: { code: 'network', params: {}, hint: null, status: 0 },
    });
    await fireEvent.press(await typedAndReady());
    expect(
      await screen.findByText('We could not confirm it is you. Nothing was changed.'),
    ).toBeOnTheScreen();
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
