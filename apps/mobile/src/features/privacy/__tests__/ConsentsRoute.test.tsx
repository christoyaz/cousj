// M59's route (05 §3.2 `(account)/privacy/consents`; B43): reads list_my_consents (queries.ts), opens the
// charter and the notice in M66 (`/legal/charter`, `/legal/privacy_notice`) and the phone's settings, and
// withdraws a consent with record_consent at the version its grant named, then reads the list again. A failed
// withdrawal keeps the consent and says why in a snackbar. lib/supabase is a fake; the data is fictitious.
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { notePinConsent, usePinWithdrawn } from '../../../lib/pin-consent';
import { renderWithI18n } from '../../../test/render';
import { ConsentsRoute } from '../screens/ConsentsRoute';

type Answer = { data: unknown; error: unknown; status: number };
const at = '2026-10-12T09:00:00+03:00';
const row = (purpose: string, state: string, version: string | null) => ({
  purpose,
  state,
  version,
  at: version === null ? null : at,
  current_version: purpose === 'live_location' ? 'live_location@v2' : `${purpose}@v1`,
  up_to_date:
    state === 'granted' &&
    version === (purpose === 'live_location' ? 'live_location@v2' : `${purpose}@v1`),
});
let mockLive = 'granted';
let mockPins = 'none';
let mockOffline = false;
// While set, the next reads answer only once it resolves.
let mockHold: Promise<void> | null = null;
const mockList = () => [
  row('charter', 'granted', 'charter@v1'),
  row('privacy_notice', 'none', null),
  row('location_pin', mockPins, mockPins === 'none' ? null : 'location_pin@v1'),
  row('live_location', mockLive, 'live_location@v2'),
  row('notifications', 'none', null),
];
let mockWithdraw: () => Answer;
const mockRpc = jest.fn((name: string, args?: Record<string, unknown>) => ({
  abortSignal: async () => {
    if (name === 'list_my_consents' && mockHold !== null) await mockHold;
    return Promise.resolve<Answer>(
      name === 'list_my_consents' && mockOffline
        ? { data: null, error: { message: 'Failed to fetch' }, status: 0 }
        : name === 'list_my_consents'
          ? { data: mockList(), error: null, status: 200 }
          : name === 'record_consent' && args !== undefined
            ? mockWithdraw()
            : { data: null, error: { message: 'unexpected' }, status: 500 },
    );
  },
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args),
  }),
}));

const mockPush = jest.fn<undefined, [string]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));

const LIVE_GIVEN = 'Live location sharing, Needed to offer rides · given 12 Oct 2026';

beforeEach(() => {
  resetConnection();
  mockLive = 'granted';
  mockPins = 'none';
  mockOffline = false;
  mockHold = null;
  mockPush.mockClear();
  mockRpc.mockClear();
  mockWithdraw = () => {
    mockLive = 'withdrawn';
    return {
      data: { purpose: 'live_location', action: 'withdraw', recorded: true },
      error: null,
      status: 200,
    };
  };
});

describe('ConsentsRoute (M59 wired)', () => {
  it('reads the list, and the charter opens its text', async () => {
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Community charter, Accepted v1 · 12 Oct 2026' }),
    );
    expect(mockPush).toHaveBeenCalledWith('/legal/charter');
    expect(mockRpc).toHaveBeenCalledWith('list_my_consents', undefined);
  });

  it('a row that opens the settings opens them', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Notifications, Not given · Open settings' }),
    );
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });

  it('withdraws live location at the version its grant named, then reads the list again', async () => {
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: LIVE_GIVEN }));
    await fireEvent.press(screen.getByRole('button', { name: 'Stop sharing' }));
    expect(mockRpc).toHaveBeenCalledWith('record_consent', {
      p_purpose: 'live_location',
      p_text_version: 'live_location@v2',
      p_action: 'withdraw',
    });
    expect(
      await screen.findByRole('button', {
        name: 'Live location sharing, Needed to offer rides · withdrawn 12 Oct 2026',
      }),
    ).toBeOnTheScreen();
    expect(mockRpc.mock.calls.filter(([name]) => name === 'list_my_consents')).toHaveLength(2);
  });

  it('a failed withdrawal keeps the consent and says why', async () => {
    mockWithdraw = () => ({
      data: null,
      error: {
        code: 'PT403',
        message: 'account_inactive',
        details: '{"reason": "deleting"}',
        hint: 'errors.account_inactive',
      },
      status: 403,
    });
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: LIVE_GIVEN }));
    await fireEvent.press(screen.getByRole('button', { name: 'Stop sharing' }));
    await waitFor(() =>
      expect(screen.queryByRole('header', { name: 'Stop sharing your live location?' })).toBeNull(),
    );
    expect(screen.getByRole('button', { name: LIVE_GIVEN })).toBeOnTheScreen();
    expect(screen.getByText("Your account can't do this right now.")).toBeOnTheScreen();
  });

  it('an offline withdrawal keeps the list on screen', async () => {
    mockWithdraw = () => {
      mockOffline = true;
      return { data: null, error: { message: 'Failed to fetch' }, status: 0 };
    };
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: LIVE_GIVEN }));
    await fireEvent.press(screen.getByRole('button', { name: 'Stop sharing' }));
    await screen.findByText('No connection. Check your network and try again.');
    await waitFor(() =>
      expect(mockRpc.mock.calls.filter(([n]) => n === 'list_my_consents')).toHaveLength(2),
    );
    expect(screen.getByRole('button', { name: LIVE_GIVEN })).toBeOnTheScreen();
  });

  it('tells the rest of the app once pin placement is withdrawn', async () => {
    mockPins = 'granted';
    mockWithdraw = () => {
      mockPins = 'withdrawn';
      return {
        data: { purpose: 'location_pin', action: 'withdraw', recorded: true },
        error: null,
        status: 200,
      };
    };
    notePinConsent('allowed');
    const { result } = await renderHook(() => usePinWithdrawn());
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /^Location for pin/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('reads the list again when the answer to a withdrawal is lost, and tells the app', async () => {
    mockPins = 'granted';
    mockWithdraw = () => {
      mockPins = 'withdrawn';
      return { data: null, error: { message: 'Failed to fetch' }, status: 0 };
    };
    notePinConsent('allowed');
    const { result } = await renderHook(() => usePinWithdrawn());
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /^Location for pin/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('tells the app of a withdrawal made elsewhere once the list is read', async () => {
    mockPins = 'withdrawn';
    notePinConsent('allowed');
    const { result } = await renderHook(() => usePinWithdrawn());
    await renderWithI18n(<ConsentsRoute />);
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('keeps the list, marks the consent withdrawn and offers Try again when the read after it fails', async () => {
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: LIVE_GIVEN }));
    mockWithdraw = () => {
      mockLive = 'withdrawn';
      mockOffline = true;
      return {
        data: { purpose: 'live_location', action: 'withdraw', recorded: true },
        error: null,
        status: 200,
      };
    };
    await fireEvent.press(screen.getByTestId('privacy-consents-withdraw-confirm'));
    expect(await screen.findByText("Couldn't refresh.")).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: /^Live location sharing, Needed to offer rides · withdrawn/,
      }),
    ).toBeOnTheScreen();
    mockOffline = false;
    // While the retry runs the strip is busy, and a second press starts no second read (07 §5.11).
    let release: () => void = () => undefined;
    mockHold = new Promise((resolve) => (release = resolve));
    const reads = () => mockRpc.mock.calls.filter(([name]) => name === 'list_my_consents').length;
    const before = reads();
    const retry = screen.getByRole('button', { name: /Try again/ });
    await fireEvent.press(retry);
    expect(screen.getByRole('button', { name: /Try again/ })).toBeBusy();
    await fireEvent.press(screen.getByRole('button', { name: /Try again/ }));
    expect(reads()).toBe(before + 1);
    release();
    await waitFor(() => expect(screen.queryByText("Couldn't refresh.")).toBeNull());
    expect(
      screen.getByRole('button', {
        name: 'Live location sharing, Needed to offer rides · withdrawn 12 Oct 2026',
      }),
    ).toBeOnTheScreen();
  });

  it('offline, shows the offline strip alone over the kept list (05 §4.1 S-OFF)', async () => {
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: LIVE_GIVEN }));
    mockWithdraw = () => {
      mockLive = 'withdrawn';
      mockOffline = true;
      return {
        data: { purpose: 'live_location', action: 'withdraw', recorded: true },
        error: null,
        status: 200,
      };
    };
    await fireEvent.press(screen.getByTestId('privacy-consents-withdraw-confirm'));
    expect(await screen.findByText("Couldn't refresh.")).toBeOnTheScreen();
    await act(() => setConnection({ offline: true }));
    expect(screen.queryByText("Couldn't refresh.")).toBeNull();
    expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull();
    await act(() => setConnection({ offline: false }));
    expect(screen.getByText("Couldn't refresh.")).toBeOnTheScreen();
  });

  // Last in the file: two presses in one batch overlap React's act() scopes, which would spoil the next test.
  it('two presses of the confirm button send one withdrawal', async () => {
    await renderWithI18n(<ConsentsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: LIVE_GIVEN }));
    const confirm = screen.getByRole('button', { name: 'Stop sharing' });
    // Both presses land before React renders the busy state in between.
    await Promise.all([fireEvent.press(confirm), fireEvent.press(confirm)]);
    await screen.findByRole('button', {
      name: 'Live location sharing, Needed to offer rides · withdrawn 12 Oct 2026',
    });
    expect(mockRpc.mock.calls.filter(([name]) => name === 'record_consent')).toHaveLength(1);
  });
});
