// M66's route (05 §3.2 `(public)/legal/[doc]`, §5 M66): it takes only charter, privacy_notice and licences
// and shows M68 for any other `doc`. Signed in, it reads get_legal_document(doc) under a 10 s abort; with no
// session it never calls the RPC (02 DM-2: anon gets 42501) and shows M68 until the bundled copy exists.
// lib/supabase is a fake; the text is a fixture, no real wording.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { LEGAL_TIMEOUT_MS } from '../queries';
import { LegalDocumentRoute } from '../screens/LegalDocumentRoute';

// M68 comes from features/boot, whose barrel also holds the account cache (AsyncStorage, B24): its Jest
// stand-in, as UpdateRequiredRoute.test.tsx takes it.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

type Answer = { data: unknown; error: unknown; status: number };

const mockRpc = jest.fn<
  { abortSignal: (signal: AbortSignal) => Promise<Answer> },
  [string, Record<string, unknown>]
>();
const mockGetSession = jest.fn<Promise<{ data: { session: object | null } }>, []>();

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => mockRpc(name, args),
    auth: { getSession: () => mockGetSession() },
  }),
}));

const mockParams: { doc?: string | string[] } = {};
const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
}));

const ROW = {
  kind: 'privacy_notice',
  version: '1.2',
  title: 'Fixture privacy text',
  body_md: '## Fixture section\n\nA fixture paragraph.',
  published_at: '2026-10-04T23:30:00Z',
};
const NOT_AVAILABLE =
  "This page isn't available. It may have been cancelled or you may not have access.";
const OFFLINE = 'No connection. Check your network and try again.';

/** The calls' abort signals, in order. */
const signals: AbortSignal[] = [];

function answers(...queue: (Answer | 'hang')[]): void {
  mockRpc.mockImplementation(() => ({
    abortSignal: (signal) => {
      signals.push(signal);
      const next = queue.shift() ?? 'hang';
      if (next !== 'hang') return Promise.resolve(next);
      // supabase-js resolves an aborted call with status 0, as postgrest-js does.
      return new Promise((resolve) => {
        signal.addEventListener('abort', () =>
          resolve({ data: null, error: { message: 'AbortError' }, status: 0 }),
        );
      });
    },
  }));
}

function signedIn(signed: boolean): void {
  mockGetSession.mockResolvedValue({ data: { session: signed ? { user: {} } : null } });
}

beforeEach(() => {
  jest.clearAllMocks();
  signals.length = 0;
  mockParams.doc = 'privacy_notice';
  mockRouter.canGoBack.mockReturnValue(true);
  signedIn(true);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('LegalDocumentRoute: M66', () => {
  it('signed in, reads get_legal_document(doc) with an abort signal and shows the text', async () => {
    answers({ data: ROW, error: null, status: 200 });
    await renderWithI18n(<LegalDocumentRoute />);
    expect(await screen.findByRole('header', { name: 'Fixture privacy text' })).toBeOnTheScreen();
    expect(screen.getByText('Version 1.2 · published 5 Oct 2026')).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('get_legal_document', { p_kind: 'privacy_notice' });
    expect(signals[0]).toBeInstanceOf(AbortSignal);
  });

  it.each(['charter', 'licences'])('accepts %s', async (doc) => {
    mockParams.doc = doc;
    answers({ data: { ...ROW, kind: doc }, error: null, status: 200 });
    await renderWithI18n(<LegalDocumentRoute />);
    expect(await screen.findByRole('header', { name: 'Fixture privacy text' })).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledWith('get_legal_document', { p_kind: doc });
  });

  it.each([['wallet_terms'], ['live_location_notice'], ['nothing'], [['charter', 'licences']]])(
    'shows M68 for doc %j and reads nothing',
    async (doc) => {
      mockParams.doc = doc;
      await renderWithI18n(<LegalDocumentRoute />);
      expect(await screen.findByText(NOT_AVAILABLE)).toBeOnTheScreen();
      expect(mockGetSession).not.toHaveBeenCalled();
      expect(mockRpc).not.toHaveBeenCalled();
    },
  );

  it('with no session never calls the RPC and shows M68 (02 DM-2)', async () => {
    signedIn(false);
    await renderWithI18n(<LegalDocumentRoute />);
    expect(await screen.findByText(NOT_AVAILABLE)).toBeOnTheScreen();
    expect(mockGetSession).toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('shows M68 when no text of the kind is published (not_found)', async () => {
    answers({
      data: null,
      error: { code: 'PT404', message: 'not_found', details: null, hint: 'errors.not_found' },
      status: 404,
    });
    await renderWithI18n(<LegalDocumentRoute />);
    expect(await screen.findByText(NOT_AVAILABLE)).toBeOnTheScreen();
  });

  it('Get help under S-ERR pushes /help, keeping the viewer underneath (B26)', async () => {
    jest.useFakeTimers();
    answers('hang');
    await renderWithI18n(<LegalDocumentRoute />);
    await waitFor(() => expect(signals).toHaveLength(1));
    await act(() => {
      jest.advanceTimersByTime(LEGAL_TIMEOUT_MS);
    });
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith('/help');
  });

  it('aborts after 10 s, shows S-ERR, and Try again reads again', async () => {
    jest.useFakeTimers();
    answers('hang', { data: ROW, error: null, status: 200 });
    await renderWithI18n(<LegalDocumentRoute />);
    await waitFor(() => expect(signals).toHaveLength(1));
    expect(LEGAL_TIMEOUT_MS).toBe(10_000);
    await act(() => {
      jest.advanceTimersByTime(LEGAL_TIMEOUT_MS - 1);
    });
    expect(signals[0]?.aborted).toBe(false);
    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(signals[0]?.aborted).toBe(true);
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('header', { name: 'Fixture privacy text' })).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });

  it('a fault it cannot name shows the unknown line with the screen reference', async () => {
    answers({ data: { not: 'a document' }, error: null, status: 200 });
    await renderWithI18n(<LegalDocumentRoute />);
    expect(
      await screen.findByText('Something went wrong. Try again, or contact help with code M66.'),
    ).toBeOnTheScreen();
  });

  it('Back goes back, or to the index when there is nothing to go back to', async () => {
    answers({ data: ROW, error: null, status: 200 }, { data: ROW, error: null, status: 200 });
    const { unmount } = await renderWithI18n(<LegalDocumentRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await unmount();

    mockRouter.canGoBack.mockReturnValue(false);
    await renderWithI18n(<LegalDocumentRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});
