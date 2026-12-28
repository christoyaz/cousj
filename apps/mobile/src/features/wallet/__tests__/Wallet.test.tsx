// M51, M54, M55 and Profile's wallet row (05; X6), behind features.wallet: the flag and the three reads are
// fakes at the api-client, so the hooks run as built. Fictitious money and people.
import type * as ApiClient from '@cousj/api-client';
import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { ProfileScreen } from '../../profile/screens/ProfileScreen';
import { useWalletRow } from '../queries';
import { HistoryRoute, HoldsRoute, WalletRoute } from '../screens/routes';

const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};
// The pages stay mounted: refocus() is the page coming into view again.
const mockFocused = new Set<() => unknown>();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual<object>('expo-router'),
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => (() => void) | undefined) =>
      useEffect(() => {
        mockFocused.add(effect);
        const end = effect();
        return () => {
          mockFocused.delete(effect);
          end?.();
        };
      }, [effect]),
    Redirect: ({ href }: { href: string }) => {
      mockRouter.replace(href);
      return null;
    },
  };
});
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
const mockFlag = jest.fn();
const mockSummary = jest.fn();
const mockHolds = jest.fn();
const mockHistory = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<typeof ApiClient>('@cousj/api-client'),
  getFeatureFlag: (...args: unknown[]) => mockFlag(...args) as unknown,
  getWalletSummary: (...args: unknown[]) => mockSummary(...args) as unknown,
  listWalletHolds: (...args: unknown[]) => mockHolds(...args) as unknown,
  listWalletHistory: (...args: unknown[]) => mockHistory(...args) as unknown,
}));

const ok = <T,>(data: T) => Promise.resolve({ data, error: null });
const failed = () => Promise.resolve({ data: null, error: { code: 'network', params: {} } });
const SUMMARY = { eligible: true, paidRides: true, availableMinor: 1835, heldMinor: 165 };
const entry = (id: number, kind: string, amountMinor: number) => ({
  id,
  kind,
  amountMinor,
  at: '2026-12-21T09:00:00+02:00',
  tripId: null,
});
const HOLD = {
  bookingId: '00000000-0000-4000-8000-000000000001',
  tripId: '00000000-0000-4000-8000-000000000002',
  departureAt: '2026-12-28T07:25:00+02:00',
  direction: 'to_campus',
  campusCode: 'CST',
  driverName: 'Karim Haddad',
  amountMinor: 165,
  disputed: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused.clear();
  mockFlag.mockImplementation(() => ok(true));
  mockSummary.mockImplementation(() => ok(SUMMARY));
  mockHolds.mockImplementation(() => ok([HOLD]));
  mockHistory.mockImplementation(() =>
    ok({ items: [entry(2, 'release', -165), entry(1, 'topup_credit', 2000)], nextCursor: null }),
  );
});

const show = async (node: React.ReactElement) => {
  await renderWithI18n(node);
  await act(async () => {});
};

describe('M51 Wallet', () => {
  it('shows the balance, what is held and the last entries, as test money', async () => {
    await show(<WalletRoute />);
    expect(screen.getByText('TEST MODE: fictitious money. No real payment happens.')).toBeVisible();
    expect(screen.getByLabelText('Balance, $20.00 (test)')).toBeVisible();
    expect(screen.getByLabelText('Ride paid, −$1.65 (test), Mon 21 Dec')).toBeVisible();
    expect(screen.getByLabelText('Test money added, +$20.00 (test), Mon 21 Dec')).toBeVisible();
    await fireEvent.press(screen.getByRole('button', { name: '$1.65 (test) held for your rides' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/wallet/holds');
    await fireEvent.press(screen.getByRole('button', { name: 'History' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/wallet/history');
  });

  it("names money received for a ride, and a movement it doesn't know", async () => {
    mockHistory.mockImplementation(() =>
      ok({ items: [entry(4, 'release', 165), entry(3, 'something_new', -100)], nextCursor: null }),
    );
    await show(<WalletRoute />);
    expect(screen.getByLabelText('Ride money received, +$1.65 (test), Mon 21 Dec')).toBeVisible();
    expect(screen.getByLabelText('Wallet change, −$1.00 (test), Mon 21 Dec')).toBeVisible();
    expect(screen.getByRole('header', { name: 'Week of Mon 21 Dec' })).toBeVisible();
  });

  it('says when paid rides are paused', async () => {
    mockSummary.mockImplementation(() => ok({ ...SUMMARY, paidRides: false }));
    await show(<WalletRoute />);
    expect(screen.getByText('Paid rides are paused. All rides are free for now.')).toBeVisible();
  });

  it.each([
    ['the flag is off', () => mockFlag.mockImplementation(() => ok(false))],
    [
      'the member has no wallet',
      () => mockSummary.mockImplementation(() => ok({ ...SUMMARY, eligible: false })),
    ],
  ])('leaves when %s', async (_name, arrange) => {
    arrange();
    await show(<WalletRoute />);
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('a failed read offers Try again', async () => {
    mockSummary.mockImplementationOnce(failed);
    await show(<WalletRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => {});
    expect(screen.getByLabelText('Balance, $20.00 (test)')).toBeVisible();
  });
});

describe('M54 Held amounts', () => {
  it('lists each held seat with its driver', async () => {
    await show(<HoldsRoute />);
    expect(
      screen.getByLabelText('Held for Mon 28 Dec 07:25 with Karim Haddad, $1.65 (test)'),
    ).toBeVisible();
  });

  it('names no driver it was not given, and says a ride is under review', async () => {
    mockHolds.mockImplementation(() => ok([{ ...HOLD, driverName: null, disputed: true }]));
    await show(<HoldsRoute />);
    expect(
      screen.getByLabelText('Held for Mon 28 Dec 07:25, $1.65 (test), Under review'),
    ).toBeVisible();
  });

  it('says when nothing is held', async () => {
    mockHolds.mockImplementation(() => ok([]));
    await show(<HoldsRoute />);
    expect(screen.getByText('Nothing is held right now.')).toBeVisible();
  });
});

describe('M55 History', () => {
  it('reads the next page on Show more', async () => {
    mockHistory.mockImplementation((_client: unknown, cursor: number | null) =>
      cursor === null
        ? ok({ items: [entry(9, 'release', 165)], nextCursor: 9 })
        : ok({ items: [entry(3, 'something_new', -100)], nextCursor: null }),
    );
    await show(<HistoryRoute />);
    expect(screen.getByLabelText('Ride money received, +$1.65 (test), Mon 21 Dec')).toBeVisible();
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await act(async () => {});
    expect(screen.getByLabelText('Wallet change, −$1.00 (test), Mon 21 Dec')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});

const refocus = async () => {
  await act(async () => {
    for (const effect of [...mockFocused]) effect();
    await Promise.resolve();
  });
};

describe('M55 History, a next page', () => {
  it('keeps what is shown when it fails, and reads it again on the next press', async () => {
    let fails = true;
    mockHistory.mockImplementation((_client: unknown, cursor: number | null) => {
      if (cursor === null) return ok({ items: [entry(9, 'release', 900)], nextCursor: 9 });
      if (fails) return failed();
      return ok({ items: [entry(8, 'release', 800)], nextCursor: null });
    });
    await show(<HistoryRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await act(async () => {});
    expect(screen.getByText('Older movements could not be loaded.')).toBeVisible();
    expect(screen.getByLabelText(/\+\$9\.00/)).toBeVisible();
    fails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await act(async () => {});
    expect(screen.getByLabelText(/\+\$8\.00/)).toBeVisible();
    expect(screen.queryByText('Older movements could not be loaded.')).toBeNull();
  });

  it('is aborted when the page is left', async () => {
    let asked: AbortSignal | undefined;
    mockHistory.mockImplementation((_c: unknown, cursor: number | null, signal: AbortSignal) => {
      if (cursor === null) return ok({ items: [entry(9, 'release', 900)], nextCursor: 9 });
      asked = signal;
      return new Promise(() => {});
    });
    const page = await renderWithI18n(<HistoryRoute />);
    await act(async () => {});
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await page.unmount();
    expect(asked?.aborted).toBe(true);
  });
});

describe('coming back to a page', () => {
  it('a failed read keeps what was shown, under Try again', async () => {
    await show(<WalletRoute />);
    mockSummary.mockImplementationOnce(failed);
    await refocus();
    expect(screen.getByLabelText('Balance, $20.00 (test)')).toBeVisible();
    await fireEvent.press(screen.getByRole('button', { name: /Couldn't refresh/ }));
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /Couldn't refresh/ })).toBeNull();
  });

  it('drops an older page that answers after the list was read again', async () => {
    let late: (value: unknown) => void = () => {};
    mockHistory.mockImplementation((_client: unknown, cursor: number | null) => {
      if (cursor === null) return ok({ items: [entry(9, 'release', 900)], nextCursor: 9 });
      if (cursor === 9) return ok({ items: [entry(8, 'release', 800)], nextCursor: 8 });
      return new Promise((resolve) => {
        late = resolve;
      });
    });
    await show(<HistoryRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await act(async () => {});
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await refocus();
    await act(async () => {
      late({ data: { items: [entry(7, 'release', 700)], nextCursor: null }, error: null });
      await Promise.resolve();
    });
    expect(screen.queryByLabelText(/\+\$7\.00/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await act(async () => {});
    expect(screen.getByLabelText(/\+\$8\.00/)).toBeVisible();
  });
});

describe("Profile's wallet row", () => {
  it('is nothing while the flag is off, and reads no wallet', async () => {
    mockFlag.mockImplementation(() => ok(false));
    const { result } = await renderHook(() => useWalletRow());
    await act(async () => {});
    expect(result.current).toBeNull();
    expect(mockSummary).not.toHaveBeenCalled();
  });

  it('carries the balance for a member with a wallet', async () => {
    const { result } = await renderHook(() => useWalletRow());
    await act(async () => {});
    expect(result.current).toEqual({ balanceMinor: 2000 });
  });

  it('reads the flag again on coming back when it could not be read', async () => {
    mockFlag.mockImplementationOnce(failed);
    const { result } = await renderHook(() => useWalletRow());
    await act(async () => {});
    expect(result.current).toBeNull();
    await refocus();
    await act(async () => {});
    expect(result.current).toEqual({ balanceMinor: 2000 });
  });

  it('is drawn under Your rides with the balance', async () => {
    const onOpen = jest.fn();
    await show(
      <ProfileScreen
        fullName="Maya Khoury"
        verified={false}
        faculty={null}
        onOpen={onOpen}
        onSignOut={jest.fn()}
        wallet={{ balanceMinor: 2000 }}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /Wallet.*\$20\.00 \(test\)/ }));
    expect(onOpen).toHaveBeenCalledWith('wallet');
  });
});
