// M67's route (05 §3.2 `(public)/help`; B26): it reads the public support address (get_public_config(), anon
// may call it, so Help works before sign-in) under the 10 s limit, opens the mail app on Contact support and
// Report a problem, and goes back. The client and the mail app are fakes; the address is a .test one.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { HelpRoute } from '../index';

type Answer = { data: unknown; error: unknown; status: number };

const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
const mockAnswers: (Answer | Promise<Answer>)[] = [];
const mockSignals: AbortSignal[] = [];
const mockRpc = jest.fn((name: string) => ({
  abortSignal: (signal: AbortSignal) => {
    mockSignals.push(signal);
    expect(name).toBe('get_public_config');
    return Promise.resolve(mockAnswers.shift() ?? NO_NETWORK);
  },
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useRouter: () => mockRouter,
}));
/** The setting's read (app_settings, contest.window), as a signed-in member gets it. */
const mockFrom = () => ({
  select: () => ({
    eq: () => ({
      abortSignal: () => Promise.resolve({ data: [{ value: 3 }], error: null, status: 200 }),
    }),
  }),
});
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({ rpc: mockRpc, from: mockFrom }),
}));
jest.mock('../../../lib/buildInfo', () => ({
  getBuildInfo: () => ({
    version: '1.0.0',
    build: '7',
    commit: 'abc1234def',
    environment: 'staging',
  }),
}));

const NO_NETWORK: Answer = { data: null, error: { message: 'Network request failed' }, status: 0 };

function config(address: string): Answer {
  return {
    data: {
      'auth.provider': 'keycloak',
      'app.min_version': { android: '0.0.0', ios: '0.0.0' },
      'app.maintenance': false,
      'support.contact_email': address,
    },
    error: null,
    status: 200,
  };
}

const CONTACT = 'Contact support';
const REPORT = 'Report a problem with the app';
const NONE = "The support contact isn't available right now. Please try again later.";
const BODY = encodeURIComponent(
  '\r\n\r\n--\r\nApp version: 1.0.0 (build 7)\r\nSupport code: staging-android-abc1234',
);

let openURL: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  mockAnswers.length = 0;
  mockSignals.length = 0;
  mockRouter.canGoBack.mockReturnValue(true);
  jest.replaceProperty(Platform, 'OS', 'android');
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
});

describe('HelpRoute', () => {
  it("says the server's contest window in the answer about a driver who did not come", async () => {
    mockAnswers.push(config('support@demo.usj.test'));
    await renderWithI18n(<HelpRoute />);
    await fireEvent.press(screen.getByTestId('help.faq.driverNoShow'));
    expect(
      await screen.findByText(
        /can contest it within 3 min\. Counts only: nothing happens automatically\.$/,
      ),
    ).toBeOnTheScreen();
  });

  it('opens the mail app to the public address, with the version and the support code', async () => {
    mockAnswers.push(config('support@demo.usj.test'));
    await renderWithI18n(<HelpRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: CONTACT }));
    expect(openURL).toHaveBeenCalledWith(
      `mailto:support@demo.usj.test?subject=${encodeURIComponent('CoUSJ support')}&body=${BODY}`,
    );
  });

  it('opens a problem report with its own subject', async () => {
    mockAnswers.push(config('support@demo.usj.test'));
    await renderWithI18n(<HelpRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: REPORT }));
    expect(openURL).toHaveBeenCalledWith(
      `mailto:support@demo.usj.test?subject=${encodeURIComponent('CoUSJ: a problem with the app')}&body=${BODY}`,
    );
  });

  it('says the contact is not available when none is set, or the address is not one plain address', async () => {
    for (const value of ['', 'support@demo.usj.test?bcc=other@demo.usj.test']) {
      mockAnswers.push(config(value));
      const view = await renderWithI18n(<HelpRoute />);
      expect(await screen.findByText(NONE)).toBeTruthy();
      expect(openURL).not.toHaveBeenCalled();
      await view.unmount();
    }
  });

  it('says the contact is not available when the read fails', async () => {
    mockAnswers.push(NO_NETWORK);
    await renderWithI18n(<HelpRoute />);
    expect(await screen.findByText(NONE)).toBeTruthy();
  });

  it('gives the read 10 s, then says the contact is not available', async () => {
    jest.useFakeTimers();
    try {
      mockAnswers.push(new Promise<Answer>(() => undefined));
      await renderWithI18n(<HelpRoute />);
      expect(screen.queryByText(NONE)).toBeNull();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
      expect(mockSignals[0]?.aborted).toBe(true);
      expect(screen.getByText(NONE)).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  // Review round 1 (cross-checked): the limit, a late answer, the timer after an answer in time, and iOS.
  it('keeps Contact support busy until exactly 10 s', async () => {
    jest.useFakeTimers();
    try {
      mockAnswers.push(new Promise<Answer>(() => undefined));
      await renderWithI18n(<HelpRoute />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(9_999);
      });
      expect(screen.getByRole('button', { name: CONTACT })).toBeBusy();
      expect(mockSignals[0]?.aborted).toBe(false);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(screen.getByText(NONE)).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('drops an answer that comes after the 10 s', async () => {
    jest.useFakeTimers();
    try {
      let settle: (answer: Answer) => void = () => undefined;
      mockAnswers.push(new Promise<Answer>((resolve) => (settle = resolve)));
      await renderWithI18n(<HelpRoute />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
      await act(async () => {
        settle(config('support@demo.usj.test'));
        await Promise.resolve();
      });
      expect(screen.getByText(NONE)).toBeTruthy();
      expect(screen.queryByRole('button', { name: CONTACT })).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps an address that came in time after the 10 s have passed', async () => {
    jest.useFakeTimers();
    try {
      mockAnswers.push(config('support@demo.usj.test'));
      await renderWithI18n(<HelpRoute />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
      expect(screen.queryByText(NONE)).toBeNull();
      expect(screen.getByRole('button', { name: CONTACT })).not.toBeBusy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('names iOS in the support code on an iPhone', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    mockAnswers.push(config('support@demo.usj.test'));
    await renderWithI18n(<HelpRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: CONTACT }));
    expect(openURL).toHaveBeenCalledWith(
      `mailto:support@demo.usj.test?subject=${encodeURIComponent('CoUSJ support')}&body=${encodeURIComponent(
        '\r\n\r\n--\r\nApp version: 1.0.0 (build 7)\r\nSupport code: staging-ios-abc1234',
      )}`,
    );
  });

  it('aborts the read when the screen goes', async () => {
    mockAnswers.push(new Promise<Answer>(() => undefined));
    const view = await renderWithI18n(<HelpRoute />);
    await waitFor(() => expect(mockSignals).toHaveLength(1));
    await view.unmount();
    expect(mockSignals[0]?.aborted).toBe(true);
  });

  it('never throws when no mail app opens the link', async () => {
    openURL.mockRejectedValue(new Error('No app to open mailto:'));
    mockAnswers.push(config('support@demo.usj.test'));
    await renderWithI18n(<HelpRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: CONTACT }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(openURL).toHaveBeenCalledTimes(1);
  });

  it('goes back, or to the start when Help was the first page (a deep link)', async () => {
    mockAnswers.push(config('support@demo.usj.test'), config('support@demo.usj.test'));
    const view = await renderWithI18n(<HelpRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    await view.unmount();
    mockRouter.canGoBack.mockReturnValue(false);
    await renderWithI18n(<HelpRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('offers Try again after a failed read, and reads the address again (05 §4.1 S-ERR)', async () => {
    mockAnswers.push(NO_NETWORK, config('support@demo.usj.test'));
    await renderWithI18n(<HelpRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: CONTACT })).toBeOnTheScreen();
    expect(screen.queryByText(NONE)).toBeNull();
  });

  it('offers no Try again when the server answers that there is no address', async () => {
    mockAnswers.push(config(''));
    await renderWithI18n(<HelpRoute />);
    expect(await screen.findByText(NONE)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
