// M09's route (05 §5 M09, §3.2 `restricted.tsx`, §6.1): RestrictedRoute reads get_my_account_state() under
// the 10 s limit and gives the pure RestrictedScreen its state and its four actions. A running suspension or
// a ban shows M09; a state that reads `active` (the suspension ended) goes back to the index, where the boot
// flow decides; a failed read is the error state with Try again. The rows open 05 §3.2's paths, and Sign out
// is 05 §6.1's step 3 (the local sign-out) before the index. The read gives up after 10 s and is aborted when
// the page goes; errors.unknown shows the page's reference. The account state is fictitious.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { RestrictedRoute } from '../index';

type Answer = { data: unknown; error: unknown; status: number };

const mockRouter = { push: jest.fn(), replace: jest.fn() };
/** The answers the reads get, in order; a promise is an answer still on its way. */
const mockAnswers: (Answer | Promise<Answer>)[] = [];
/** The abort signal each read was given. */
const mockSignals: AbortSignal[] = [];
const mockRpc = jest.fn();
const mockSignOut = jest.fn();

// The rest of expo-router stays real: the root layout's theme provider takes the navigation theme from it.
jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useRouter: () => mockRouter,
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({ rpc: mockRpc, auth: { signOut: mockSignOut } }),
}));
// Sign-out's step 1 (05 §6.1; B25): this phone's push token is unregistered before the session ends.
const mockUnregisterPush = jest.fn(() => Promise.resolve());
jest.mock('../../../lib/push-native', () => ({ unregisterPush: () => mockUnregisterPush() }));
// M09 takes PageHeadline from onboarding's index, whose M06 route now loads the boot gate's account cache on
// AsyncStorage (B24): AsyncStorage's own Jest stand-in, as RestrictedScreen's suite takes it; nothing here
// reads or writes it.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// 00:30 on Mon 12 Oct in Beirut (UTC+3 in October), still Sun 11 Oct in UTC: the date is Beirut's.
const UNTIL = '2026-10-11T21:30:00Z';

/** get_my_account_state()'s answer as the server sends it (02 §7.1), with the given status. */
function state(status: 'active' | 'suspended' | 'banned'): Answer {
  return {
    data: {
      status,
      suspended_until: status === 'suspended' ? UNTIL : null,
      status_changed_at: '2026-10-05T09:00:00Z',
      onboarded: true,
      onboarded_at: '2026-09-14T08:00:00Z',
      age_confirmed: true,
      documents_awaiting: [],
      driver_attested: false,
      locale: 'en',
      accept_invites: true,
      deletion_requested_at: null,
    },
    error: null,
    status: 200,
  };
}

/** A fetch that failed before any answer: supabase-js resolves it with status 0 (transport-error.ts). */
const NO_NETWORK: Answer = {
  data: null,
  error: { message: 'TypeError: Network request failed' },
  status: 0,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAnswers.length = 0;
  mockSignals.length = 0;
  mockRpc.mockImplementation(() => ({
    abortSignal: (signal: AbortSignal) => {
      mockSignals.push(signal);
      return Promise.resolve(mockAnswers.shift() ?? NO_NETWORK);
    },
  }));
  mockSignOut.mockResolvedValue({ error: null });
});

/** An answer that parses as no account state: the read's `unknown` error. */
const MALFORMED: Answer = { data: { status: 'frozen' }, error: null, status: 200 };

/** An answer that stays on its way until the test settles it. */
function pending(): { answer: Promise<Answer>; settle: (answer: Answer) => void } {
  const holder: { settle: (answer: Answer) => void } = { settle: () => undefined };
  const answer = new Promise<Answer>((resolve) => {
    holder.settle = resolve;
  });
  return { answer, settle: (value) => holder.settle(value) };
}

async function open(...answers: (Answer | Promise<Answer>)[]) {
  mockAnswers.push(...answers);
  await renderWithI18n(<RestrictedRoute />);
}

describe('RestrictedRoute: M09 wired to get_my_account_state() (05 §5 M09)', () => {
  it('reads the account state once, with an abort signal', async () => {
    await open(state('banned'));
    await screen.findByRole('header', { name: 'Account closed' });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('get_my_account_state');
  });

  it('while the read runs: the loading placeholder, said as "Loading your account", and no action', async () => {
    mockRpc.mockImplementation(() => ({ abortSignal: () => new Promise<Answer>(() => undefined) }));
    await renderWithI18n(<RestrictedRoute />);
    // The Skeleton shows after 300 ms (05 §4.1 S-LOAD).
    expect(await screen.findByLabelText('Loading your account')).toBeOnTheScreen();
    expect(screen.queryByRole('header')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('the reason category the server gives shows after the date', async () => {
    const answer = state('suspended');
    await open({ ...answer, data: { ...(answer.data as object), reason_code: 'unsafe_driving' } });
    expect(await screen.findByText('Until Mon 12 Oct · Reason: unsafe driving')).toBeOnTheScreen();
  });

  it('a running suspension: "Account suspended" and the Beirut date', async () => {
    await open(state('suspended'));
    expect(await screen.findByRole('header', { name: 'Account suspended' })).toBeOnTheScreen();
    expect(screen.getByText('Until Mon 12 Oct')).toBeOnTheScreen();
    // No reason until B40 brings the moderator's reason code.
    expect(screen.queryByText(/Reason/u)).toBeNull();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('a ban: "Account closed", with no date', async () => {
    await open(state('banned'));
    expect(await screen.findByRole('header', { name: 'Account closed' })).toBeOnTheScreen();
    expect(screen.queryByText(/Until/u)).toBeNull();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('an ended suspension reads active: back to the index, where the boot flow decides', async () => {
    await open(state('active'));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/'));
    expect(screen.queryByRole('header')).toBeNull();
  });

  it('a failed read: the error state, and Try again reads again, busy while the read runs', async () => {
    const second = pending();
    await open(NO_NETWORK, second.answer);
    expect(
      await screen.findByText('No connection. Check your network and try again.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('header')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).not.toBeBusy();
    // B26: Get help under the error opens M67.
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/help');
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    // The error stays up, its Try again busy and disabled, until the second read answers.
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(screen.getByText('No connection. Check your network and try again.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeBusy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
    await act(async () => {
      second.settle(state('suspended'));
      await second.answer;
    });
    expect(await screen.findByRole('header', { name: 'Account suspended' })).toBeOnTheScreen();
  });

  it("an unknown error shows the page's reference, the same after a retry that fails again", async () => {
    // The page opens at 00:53:20 UTC on Mon 30 Nov 2026: MX2K114W in base 36.
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_796_000_000_000);
    try {
      await open(MALFORMED, MALFORMED);
      const text = 'Something went wrong. Try again, or contact help with code MX2K114W.';
      expect(await screen.findByText(text)).toBeOnTheScreen();
      now.mockReturnValue(1_796_000_060_000);
      await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).not.toBeBusy());
      expect(screen.getByText(text)).toBeOnTheScreen();
    } finally {
      now.mockRestore();
    }
  });

  it.each([
    ['Download my data', '/privacy/export'],
    ['Delete my account', '/privacy/delete'],
    ['Help & contact', '/help'],
  ])('the %s row opens %s', async (name, path) => {
    await open(state('suspended'));
    await fireEvent.press(await screen.findByRole('button', { name }));
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith(path);
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('Sign out signs out on this phone only, then goes back to the index', async () => {
    await open(state('banned'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/'));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mockSignOut.mock.invocationCallOrder[0]).toBeLessThan(
      mockRouter.replace.mock.invocationCallOrder[0] ?? 0,
    );
    expect(mockRouter.push).not.toHaveBeenCalled();
    // Step 1 first: the push token goes while the session can still say whose it is.
    expect(mockUnregisterPush).toHaveBeenCalledTimes(1);
    expect(mockUnregisterPush.mock.invocationCallOrder[0]).toBeLessThan(
      mockSignOut.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('a sign-out call that rejects still goes back to the index', async () => {
    mockSignOut.mockRejectedValue(new Error('Network request failed'));
    await open(state('banned'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/'));
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});

// 05 §6.1: the read's time limit is the boot's 10 s, and a page that goes takes its read with it.
describe('RestrictedRoute: the read gives up after 10 s and goes with the page (05 §6.1)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockAnswers.push(pending().answer);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('aborts a read still running at 10 s, and not at 9.999 s', async () => {
    await renderWithI18n(<RestrictedRoute />);
    expect(mockSignals).toHaveLength(1);
    await act(async () => {
      jest.advanceTimersByTime(9_999);
      await Promise.resolve();
    });
    expect(mockSignals[0]?.aborted).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(mockSignals[0]?.aborted).toBe(true);
  });

  it('aborts the read when the page goes before it answers', async () => {
    const { unmount } = await renderWithI18n(<RestrictedRoute />);
    expect(mockSignals).toHaveLength(1);
    expect(mockSignals[0]?.aborted).toBe(false);
    await unmount();
    expect(mockSignals[0]?.aborted).toBe(true);
  });
});
