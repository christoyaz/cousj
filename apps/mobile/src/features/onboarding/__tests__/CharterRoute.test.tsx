// M06 wired to the server (05 §5 M06, S0-78; §6.1; B24): the connected first-run page reads the caller's
// account state, then each awaited text that has a published version (the charter, then the privacy
// notice), and shows them in CharterScreen's terms box. Continue accepts the texts shown and confirms 18+
// through the first-run submit, then leaves for the index once the boot, run again, lets the member there
// (the gate's useBoot is a stand-in here; B24); a refusal shows a snackbar and unlocks the
// boxes, and one that a newer text explains (a stale version, or nothing published) reads the texts again;
// Sign out ends the session on this phone. The Supabase client is a fake that answers as postgrest-js
// does; the legal texts are fixture placeholders, not real wording. Queried by role and name.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import type * as BootHref from '../../boot/boot-href';
import type { BootState } from '../../boot/boot-machine';
import { CharterRoute } from '../screens/CharterRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: unknown; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockSignOut = jest.fn<Promise<{ error: null }>, [{ scope: 'local' }]>(() =>
  Promise.resolve({ error: null }),
);
const mockReplace = jest.fn<undefined, [string]>();
const mockPush = jest.fn();

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
    auth: { signOut: mockSignOut },
  }),
}));
// Sign-out's step 1 (05 §6.1; B25): this phone's push token is unregistered before the session ends.
const mockUnregisterPush = jest.fn(() => Promise.resolve());
jest.mock('../../../lib/push-native', () => ({ unregisterPush: () => mockUnregisterPush() }));

// The real expo-router (the theme provider uses it), with a router whose replace the tests read.
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
}));

// The boot gate (B24): its re-run, whose answer the tests set. By default the run lets the member home.
const ACTIVE: BootState = { kind: 'active', offline: false };
const mockRerun = jest.fn<Promise<BootState | null>, []>();
// Only what M06 takes from the boot feature: the gate's real routing rule and a stand-in useBoot.
jest.mock('../../boot', () => ({
  isAllowed: jest.requireActual<typeof BootHref>('../../boot/boot-href').isAllowed,
  useBoot: () => ({ state: null, retry: mockRerun }),
}));

// Home's "How CoUSJ works" sheet (05 M11 S0-88): the request M06 makes once Continue went through.
const mockShowIntro = jest.fn<undefined, []>();
jest.mock('../../home', () => ({ showHowItWorksOnce: () => mockShowIntro() }));

const TITLE = 'Before you start';
const LOADING = 'Loading Before you start';
const ACCEPT = 'I accept the terms and conditions';
const ADULT = "I'm 18 or older";
const CONTINUE = 'Continue';
const SIGN_OUT = 'Sign out';
const TRY_AGAIN = 'Try again';
const NO_CONNECTION = 'No connection. Check your network and try again.';

const CHARTER_V1 = 'charter@v1';
const PRIVACY_V1 = 'privacy_notice@v1';

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
/** The server's refusal as postgrest-js hands it on (03 §1.3), its detail as JSON text. */
const raised = (code: string, status: number, detail: object = {}): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: JSON.stringify(detail) },
  status,
});
// postgrest-js's answer when the fetch fails or the signal ends it: status 0 and the error's message.
const noAnswer: Answer = {
  data: null,
  error: { message: 'TypeError: Network request failed' },
  status: 0,
};

type Awaited = { kind: 'charter' | 'privacy_notice'; version: string | null }[];

/** get_my_account_state()'s answer for a member on their first run, as the migration builds it. */
const accountState = (awaiting: Awaited, ageConfirmed = false) => ({
  status: 'active',
  suspended_until: null,
  status_changed_at: '2026-11-30T08:00:00+00:00',
  onboarded: false,
  onboarded_at: null,
  age_confirmed: ageConfirmed,
  documents_awaiting: awaiting,
  driver_attested: false,
  locale: 'en',
  accept_invites: true,
  deletion_requested_at: null,
});

// The server lists the privacy notice first: the page still shows the charter first.
const BOTH: Awaited = [
  { kind: 'privacy_notice', version: PRIVACY_V1 },
  { kind: 'charter', version: CHARTER_V1 },
];

const legal = (kind: string, version: string, title: string, body: string) => ({
  kind,
  version,
  title,
  body_md: body,
  published_at: '2026-11-28T10:00:00+00:00',
});
const TEXTS: Record<string, ReturnType<typeof legal>> = {
  // Paragraphs are split on blank lines, a line of spaces included, and trimmed. The second blank line
  // holds a space and nothing else, so a split on "\n\n" alone would leave points two and three as one.
  charter: legal(
    'charter',
    CHARTER_V1,
    'Fixture charter v1',
    'Fixture charter point one.\n\n  Fixture charter point two.  \n \nFixture charter point three.\n',
  ),
  privacy_notice: legal(
    'privacy_notice',
    PRIVACY_V1,
    'Fixture privacy notice v1',
    'Fixture privacy line.',
  ),
};

/** Every call answered well: the reads with the fixtures, the writes as the migration answers them. */
function served(awaiting: Awaited = BOTH, ageConfirmed = false) {
  return ({ name, args }: Call): Promise<Answer> => {
    const given = args as { p_kind: string; p_version: string };
    switch (name) {
      case 'get_my_account_state':
        return Promise.resolve(ok(accountState(awaiting, ageConfirmed)));
      case 'get_legal_document':
        return Promise.resolve(ok(TEXTS[given.p_kind]));
      case 'accept_legal_document':
        return Promise.resolve(
          ok({ kind: given.p_kind, version: given.p_version, onboarded: false }),
        );
      case 'confirm_age_18':
        return Promise.resolve(ok({ age_confirmed: true, onboarded: true }));
      default:
        return Promise.reject(new Error(`unexpected ${name}`));
    }
  };
}

const sent = () => mockCalls.map(({ name, args }) => ({ name, args }));
const box = (name: string) => screen.getByRole('checkbox', { name });
const button = (name: string) => screen.getByRole('button', { name });
const page = () => screen.findByRole('header', { name: TITLE });

async function tickBoth() {
  await fireEvent.press(box(ACCEPT));
  await fireEvent.press(box(ADULT));
}

beforeEach(() => {
  mockCalls.length = 0;
  mockRespond = served();
  mockSignOut.mockClear();
  mockReplace.mockClear();
  mockPush.mockClear();
  mockRerun.mockReset();
  mockShowIntro.mockClear();
  mockRerun.mockImplementation(() => Promise.resolve(ACTIVE));
});

describe('CharterRoute: M06 reads its texts (05 M06, §6.1)', () => {
  it('shows a progress bar read "Loading Before you start" while the account state loads', async () => {
    mockRespond = () => new Promise<Answer>(() => undefined);
    await renderWithI18n(<CharterRoute />);
    expect(screen.getByRole('progressbar', { name: LOADING })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: TITLE })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('reads the account state, then each awaited text, and shows the charter first, a paragraph per block', async () => {
    await renderWithI18n(<CharterRoute />);
    await page();
    expect(sent()).toEqual([
      { name: 'get_my_account_state', args: undefined },
      { name: 'get_legal_document', args: { p_kind: 'charter' } },
      { name: 'get_legal_document', args: { p_kind: 'privacy_notice' } },
    ]);
    // One time limit for the whole read, not run out.
    const [first] = mockCalls;
    for (const call of mockCalls) expect(call.signal).toBe(first?.signal);
    expect(first?.signal.aborted).toBe(false);
    expect(visibleTexts().filter((text) => text.startsWith('Fixture'))).toEqual([
      'Fixture charter v1',
      'Fixture charter point one.',
      'Fixture charter point two.',
      'Fixture charter point three.',
      'Fixture privacy notice v1',
      'Fixture privacy line.',
    ]);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(box(ACCEPT)).not.toBeChecked();
    expect(button(CONTINUE)).toBeDisabled();
  });

  it('does not read a text that has no published version', async () => {
    mockRespond = served([
      { kind: 'charter', version: CHARTER_V1 },
      { kind: 'privacy_notice', version: null },
    ]);
    await renderWithI18n(<CharterRoute />);
    await page();
    expect(sent().filter(({ name }) => name === 'get_legal_document')).toEqual([
      { name: 'get_legal_document', args: { p_kind: 'charter' } },
    ]);
    expect(screen.getByText('Fixture charter v1')).toBeOnTheScreen();
    expect(screen.queryByText('Fixture privacy notice v1')).toBeNull();
  });

  it('shows the read error with Try again, and Try again reads everything again', async () => {
    const answers = served();
    mockRespond = (call) =>
      call.name === 'get_my_account_state' ? Promise.resolve(noAnswer) : answers(call);
    await renderWithI18n(<CharterRoute />);
    expect(await screen.findByText(NO_CONNECTION)).toBeOnTheScreen();
    expect(screen.queryByRole('checkbox')).toBeNull();
    mockRespond = answers;
    await fireEvent.press(button(TRY_AGAIN));
    await page();
    expect(sent().map(({ name }) => name)).toEqual([
      'get_my_account_state',
      'get_my_account_state',
      'get_legal_document',
      'get_legal_document',
    ]);
    expect(screen.queryByText(NO_CONNECTION)).toBeNull();
  });

  it('puts Get help under the read error, which opens M67 (B26)', async () => {
    const answers = served();
    mockRespond = (call) =>
      call.name === 'get_my_account_state' ? Promise.resolve(noAnswer) : answers(call);
    await renderWithI18n(<CharterRoute />);
    expect(await screen.findByText(NO_CONNECTION)).toBeOnTheScreen();
    await fireEvent.press(button('Get help'));
    expect(mockPush).toHaveBeenCalledWith('/help');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('words a text it cannot read as the unknown error, with M06 as its code', async () => {
    const answers = served();
    mockRespond = (call) =>
      call.name === 'get_legal_document' ? Promise.resolve(ok({ kind: 'charter' })) : answers(call);
    await renderWithI18n(<CharterRoute />);
    expect(
      await screen.findByText('Something went wrong. Try again, or contact help with code M06.'),
    ).toBeOnTheScreen();
    expect(button(TRY_AGAIN)).toBeEnabled();
    expect(screen.queryByRole('header', { name: TITLE })).toBeNull();
  });

  describe('with fake timers', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('gives the reads 10 s (05 §6.1), then reads as no connection', async () => {
      // A call that waits until its signal ends it, as a fetch with no answer does.
      mockRespond = ({ signal }) =>
        new Promise<Answer>((resolve) => {
          signal.addEventListener('abort', () => resolve(noAnswer));
        });
      await renderWithI18n(<CharterRoute />);
      await act(async () => {
        jest.advanceTimersByTime(9_999);
        await Promise.resolve();
      });
      expect(mockCalls[0]?.signal.aborted).toBe(false);
      await act(async () => {
        jest.advanceTimersByTime(1);
        await Promise.resolve();
      });
      expect(mockCalls[0]?.signal.aborted).toBe(true);
      expect(await screen.findByText(NO_CONNECTION)).toBeOnTheScreen();
      expect(button(TRY_AGAIN)).toBeEnabled();
    });

    it('gives Continue 10 s (05 §6.1), then words it as no connection and unlocks the boxes', async () => {
      const answers = served();
      mockRespond = (call) =>
        call.name === 'accept_legal_document'
          ? new Promise<Answer>((resolve) => {
              call.signal.addEventListener('abort', () => resolve(noAnswer));
            })
          : answers(call);
      await renderWithI18n(<CharterRoute />);
      await page();
      mockCalls.length = 0;
      await tickBoth();
      await fireEvent.press(button(CONTINUE));
      const [write] = mockCalls;
      expect(write?.name).toBe('accept_legal_document');
      await act(async () => {
        jest.advanceTimersByTime(9_999);
        await Promise.resolve();
      });
      expect(write?.signal.aborted).toBe(false);
      await act(async () => {
        jest.advanceTimersByTime(1);
        await Promise.resolve();
      });
      expect(write?.signal.aborted).toBe(true);
      expect(await screen.findByText(NO_CONNECTION)).toBeOnTheScreen();
      expect(box(ACCEPT)).toBeEnabled();
      expect(button(CONTINUE)).toBeEnabled();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  it('aborts its reads when the page is left before they answer', async () => {
    mockRespond = () => new Promise<Answer>(() => undefined);
    const view = await renderWithI18n(<CharterRoute />);
    expect(sent().map(({ name }) => name)).toEqual(['get_my_account_state']);
    expect(mockCalls[0]?.signal.aborted).toBe(false);
    await view.unmount();
    expect(mockCalls[0]?.signal.aborted).toBe(true);
  });

  it('leaves for About you when no text awaits and 18+ is confirmed (already onboarded; it skips itself to the index when the profile holds both)', async () => {
    mockRespond = served([], true);
    await renderWithI18n(<CharterRoute />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/about-you'));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(sent().map(({ name }) => name)).toEqual(['get_my_account_state']);
    expect(screen.queryByRole('checkbox')).toBeNull();
    // The boot ran again first, so the gate no longer holds needsOnboarding (B24).
    expect(mockRerun).toHaveBeenCalledTimes(1);
    const [rerunOrder] = mockRerun.mock.invocationCallOrder;
    const [replaceOrder] = mockReplace.mock.invocationCallOrder;
    expect(rerunOrder).toBeLessThan(replaceOrder ?? 0);
    // Onboarded elsewhere: How CoUSJ works was shown there (05 M11 S0-88).
    expect(mockShowIntro).not.toHaveBeenCalled();
  });

  it('already onboarded, but the boot run again still says needsOnboarding: stays, so the gate does not bounce it back (B24)', async () => {
    mockRespond = served([], true);
    mockRerun.mockImplementation(() =>
      Promise.resolve({ kind: 'needsOnboarding', offline: false }),
    );
    await renderWithI18n(<CharterRoute />);
    await waitFor(() => expect(mockRerun).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('stays when no text awaits but 18+ is not confirmed: Continue confirms 18+ only', async () => {
    mockRespond = served([], false);
    await renderWithI18n(<CharterRoute />);
    await page();
    expect(mockReplace).not.toHaveBeenCalled();
    mockCalls.length = 0;
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/about-you'));
    expect(sent()).toEqual([{ name: 'confirm_age_18', args: { p_is_adult: true } }]);
  });

  it('no text awaits but 18+ is missing: the box still holds the terms the member is asked to accept', async () => {
    mockRespond = served([], false);
    await renderWithI18n(<CharterRoute />);
    await page();
    expect(screen.getByText('Fixture charter v1')).toBeOnTheScreen();
    expect(screen.getByText('Fixture privacy notice v1')).toBeOnTheScreen();
    expect(sent()).toEqual([
      { name: 'get_my_account_state', args: undefined },
      { name: 'get_legal_document', args: { p_kind: 'charter' } },
      { name: 'get_legal_document', args: { p_kind: 'privacy_notice' } },
    ]);
  });

  it('stays when texts await though 18+ is already confirmed', async () => {
    mockRespond = served(BOTH, true);
    await renderWithI18n(<CharterRoute />);
    await page();
    expect(screen.getByText('Fixture charter v1')).toBeOnTheScreen();
    expect(box(ACCEPT)).not.toBeChecked();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe('CharterRoute: M06 Continue and Sign out (05 M06, §6.1 Sign-out)', () => {
  it('Continue accepts the charter, then the privacy notice, at their versions, confirms 18+ and leaves for About you (M06b)', async () => {
    await renderWithI18n(<CharterRoute />);
    await page();
    mockCalls.length = 0;
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/about-you'));
    expect(sent()).toEqual([
      { name: 'accept_legal_document', args: { p_kind: 'charter', p_version: CHARTER_V1 } },
      { name: 'accept_legal_document', args: { p_kind: 'privacy_notice', p_version: PRIVACY_V1 } },
      { name: 'confirm_age_18', args: { p_is_adult: true } },
    ]);
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('Continue that went through asks Home to show How CoUSJ works, once (05 M11 S0-88)', async () => {
    await renderWithI18n(<CharterRoute />);
    await page();
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/about-you'));
    expect(mockShowIntro).toHaveBeenCalledTimes(1);
  });

  it('Continue whose boot run sends the member elsewhere (restricted) does not ask for How CoUSJ works', async () => {
    mockRerun.mockImplementation(() =>
      Promise.resolve<BootState>({ kind: 'restricted', status: 'suspended' }),
    );
    await renderWithI18n(<CharterRoute />);
    await page();
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockRerun).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockShowIntro).not.toHaveBeenCalled();
  });

  it('a refused Continue does not ask for How CoUSJ works', async () => {
    const answers = served();
    await renderWithI18n(<CharterRoute />);
    await page();
    mockRespond = (call) =>
      call.name === 'confirm_age_18'
        ? Promise.resolve(raised('invalid_input', 400))
        : answers(call);
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    expect(
      await screen.findByText("Something here isn't valid. Check it and try again."),
    ).toBeOnTheScreen();
    expect(mockShowIntro).not.toHaveBeenCalled();
  });

  it('while Continue runs, Continue is busy and the boxes are locked', async () => {
    let answer: (value: Answer) => void = () => undefined;
    const answers = served();
    await renderWithI18n(<CharterRoute />);
    await page();
    mockRespond = (call) =>
      call.name === 'confirm_age_18'
        ? new Promise<Answer>((resolve) => {
            answer = resolve;
          })
        : answers(call);
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(button(CONTINUE)).toBeBusy());
    expect(button(CONTINUE)).toBeDisabled();
    expect(box(ACCEPT)).toBeDisabled();
    expect(box(ADULT)).toBeDisabled();
    expect(mockReplace).not.toHaveBeenCalled();
    await act(async () => {
      answer(ok({ age_confirmed: true, onboarded: true }));
      await Promise.resolve();
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/about-you'));
  });

  it('a refused write shows its sentence in a snackbar, stays on the page and unlocks the boxes', async () => {
    const answers = served();
    await renderWithI18n(<CharterRoute />);
    await page();
    mockRespond = (call) =>
      call.name === 'accept_legal_document'
        ? Promise.resolve(raised('invalid_input', 400))
        : answers(call);
    mockCalls.length = 0;
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    expect(
      await screen.findByText("Something here isn't valid. Check it and try again."),
    ).toBeOnTheScreen();
    expect(sent().map(({ name }) => name)).toEqual(['accept_legal_document']);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(box(ACCEPT)).toBeEnabled();
    expect(box(ACCEPT)).toBeChecked();
    expect(box(ADULT)).toBeChecked();
    expect(button(CONTINUE)).toBeEnabled();
    expect(button(CONTINUE)).not.toBeBusy();
  });

  it('Continue with an awaited text that has no published version is refused before any write is sent', async () => {
    mockRespond = served([
      { kind: 'charter', version: CHARTER_V1 },
      { kind: 'privacy_notice', version: null },
    ]);
    await renderWithI18n(<CharterRoute />);
    await page();
    mockCalls.length = 0;
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    expect(
      await screen.findByText("This can't be done any more. Refresh and try again."),
    ).toBeOnTheScreen();
    // No write is sent: the only calls are the reads that refresh the page.
    await waitFor(() =>
      expect(sent().map(({ name }) => name)).toEqual([
        'get_my_account_state',
        'get_legal_document',
      ]),
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('a version refused as no longer current reads the texts again, shows the new one and clears the boxes', async () => {
    let current = CHARTER_V1;
    const answers = served();
    mockRespond = (call) => {
      const given = call.args as { p_version: string };
      switch (call.name) {
        case 'get_my_account_state':
          return Promise.resolve(ok(accountState([{ kind: 'charter', version: current }])));
        case 'get_legal_document':
          return Promise.resolve(
            ok(legal('charter', current, `Fixture ${current}`, `Fixture body of ${current}.`)),
          );
        case 'accept_legal_document':
          // 03 §4.1: the versions must be the current ones.
          return given.p_version === current
            ? answers(call)
            : Promise.resolve(
                raised('invalid_input', 400, { field: 'version', rule: 'stale_version' }),
              );
        default:
          return answers(call);
      }
    };
    await renderWithI18n(<CharterRoute />);
    await page();
    expect(screen.getByText('Fixture charter@v1')).toBeOnTheScreen();
    // A new charter is published while the member reads the old one.
    current = 'charter@v2';
    mockCalls.length = 0;
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    expect(
      await screen.findByText("Something here isn't valid. Check it and try again."),
    ).toBeOnTheScreen();
    expect(await screen.findByText('Fixture charter@v2')).toBeOnTheScreen();
    expect(screen.queryByText('Fixture charter@v1')).toBeNull();
    expect(sent()).toEqual([
      { name: 'accept_legal_document', args: { p_kind: 'charter', p_version: CHARTER_V1 } },
      { name: 'get_my_account_state', args: undefined },
      { name: 'get_legal_document', args: { p_kind: 'charter' } },
    ]);
    // The boxes were ticked for the old text: the new one is ticked afresh.
    expect(box(ACCEPT)).not.toBeChecked();
    expect(box(ADULT)).not.toBeChecked();
    expect(button(CONTINUE)).toBeDisabled();
    mockCalls.length = 0;
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/about-you'));
    expect(sent()).toEqual([
      { name: 'accept_legal_document', args: { p_kind: 'charter', p_version: 'charter@v2' } },
      { name: 'confirm_age_18', args: { p_is_adult: true } },
    ]);
  });

  it('"Refresh and try again" reads the texts again: a privacy notice published since is shown and the boxes clear', async () => {
    let privacy: string | null = null;
    const answers = served();
    mockRespond = (call) =>
      call.name === 'get_my_account_state'
        ? Promise.resolve(
            ok(
              accountState([
                { kind: 'charter', version: CHARTER_V1 },
                { kind: 'privacy_notice', version: privacy },
              ]),
            ),
          )
        : answers(call);
    await renderWithI18n(<CharterRoute />);
    await page();
    expect(screen.queryByText('Fixture privacy notice v1')).toBeNull();
    privacy = PRIVACY_V1;
    mockCalls.length = 0;
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    expect(
      await screen.findByText("This can't be done any more. Refresh and try again."),
    ).toBeOnTheScreen();
    expect(await screen.findByText('Fixture privacy notice v1')).toBeOnTheScreen();
    expect(sent()).toEqual([
      { name: 'get_my_account_state', args: undefined },
      { name: 'get_legal_document', args: { p_kind: 'charter' } },
      { name: 'get_legal_document', args: { p_kind: 'privacy_notice' } },
    ]);
    expect(box(ACCEPT)).not.toBeChecked();
    expect(box(ADULT)).not.toBeChecked();
    mockCalls.length = 0;
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/about-you'));
    expect(sent().map(({ name }) => name)).toEqual([
      'accept_legal_document',
      'accept_legal_document',
      'confirm_age_18',
    ]);
  });

  it('a text shown at another version than the one awaited is refused before any write, and the texts are read again', async () => {
    // A new charter is published between the account state's read and the charter's read: the page shows
    // charter@v2 while the state still awaits charter@v1.
    let awaited = CHARTER_V1;
    const answers = served();
    mockRespond = (call) => {
      switch (call.name) {
        case 'get_my_account_state':
          return Promise.resolve(ok(accountState([{ kind: 'charter', version: awaited }])));
        case 'get_legal_document':
          return Promise.resolve(
            ok(legal('charter', 'charter@v2', 'Fixture charter@v2', 'Fixture body of v2.')),
          );
        default:
          return answers(call);
      }
    };
    await renderWithI18n(<CharterRoute />);
    await page();
    expect(screen.getByText('Fixture charter@v2')).toBeOnTheScreen();
    awaited = 'charter@v2';
    mockCalls.length = 0;
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    expect(
      await screen.findByText("This can't be done any more. Refresh and try again."),
    ).toBeOnTheScreen();
    // No write is sent: the only calls are the reads that refresh the page.
    await waitFor(() =>
      expect(sent()).toEqual([
        { name: 'get_my_account_state', args: undefined },
        { name: 'get_legal_document', args: { p_kind: 'charter' } },
      ]),
    );
    expect(mockReplace).not.toHaveBeenCalled();
    // The text shown did not change, so the boxes ticked for it stay ticked.
    expect(box(ACCEPT)).toBeChecked();
    expect(box(ADULT)).toBeChecked();
    mockCalls.length = 0;
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/about-you'));
    expect(sent()).toEqual([
      { name: 'accept_legal_document', args: { p_kind: 'charter', p_version: 'charter@v2' } },
      { name: 'confirm_age_18', args: { p_is_adult: true } },
    ]);
  });

  it('Continue runs the boot again and leaves for About you only once that run lets the member there (B24)', async () => {
    let finish: (state: BootState | null) => void = () => undefined;
    mockRerun.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    await renderWithI18n(<CharterRoute />);
    await page();
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockRerun).toHaveBeenCalledTimes(1));
    expect(sent().at(-1)?.name).toBe('confirm_age_18');
    expect(mockReplace).not.toHaveBeenCalled();
    await act(() => {
      finish(ACTIVE);
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/about-you'));
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it.each<[string, BootState | null]>([
    ['still needsOnboarding', { kind: 'needsOnboarding', offline: false }],
    ['unreachable', { kind: 'unreachable' }],
    ['restricted', { kind: 'restricted', status: 'suspended' }],
    ['superseded by a newer run', null],
  ])(
    'after Continue, a boot run that does not let the member home (%s) leaves the routing to the gate: no bounce (B24)',
    async (_label, state) => {
      mockRerun.mockImplementation(() => Promise.resolve(state));
      await renderWithI18n(<CharterRoute />);
      await page();
      await tickBoth();
      await fireEvent.press(button(CONTINUE));
      await waitFor(() => expect(mockRerun).toHaveBeenCalledTimes(1));
      await act(async () => {
        await Promise.resolve();
      });
      expect(mockReplace).not.toHaveBeenCalled();
    },
  );

  it('Sign out ends the session on this phone only, then leaves for the index', async () => {
    await renderWithI18n(<CharterRoute />);
    await page();
    mockCalls.length = 0;
    await fireEvent.press(button(SIGN_OUT));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    const [signOutOrder] = mockSignOut.mock.invocationCallOrder;
    const [replaceOrder] = mockReplace.mock.invocationCallOrder;
    expect(signOutOrder).toBeLessThan(replaceOrder ?? 0);
    expect(mockCalls).toHaveLength(0);
    // Step 1 first: the push token goes while the session can still say whose it is.
    expect(mockUnregisterPush).toHaveBeenCalledTimes(1);
    expect(mockUnregisterPush.mock.invocationCallOrder[0]).toBeLessThan(
      mockSignOut.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('the terms are drawn, never shown as raw Markdown (S0-78)', async () => {
    const answers = served();
    mockRespond = (call) =>
      call.name === 'get_legal_document'
        ? Promise.resolve(
            ok(
              legal(
                (call.args as { p_kind: string }).p_kind,
                (call.args as { p_kind: string }).p_kind === 'charter' ? CHARTER_V1 : PRIVACY_V1,
                `Fixture ${(call.args as { p_kind: string }).p_kind}`,
                'Fixture opening line.\n\n## Fixture heading\n\n- Fixture point one.\n- Fixture point two.\n\n**Fixture bold:** the rest.',
              ),
            ),
          )
        : answers(call);
    await renderWithI18n(<CharterRoute />);
    await page();
    expect(visibleTexts().filter((text) => /^## |^- |\*\*/mu.test(text))).toEqual([]);
    expect(screen.getAllByRole('header', { name: 'Fixture heading' })).toHaveLength(2);
    expect(screen.getAllByText('Fixture point two.')).toHaveLength(2);
  });

  it('Continue stays busy while the boot runs again, after the texts were accepted', async () => {
    mockRerun.mockImplementation(() => new Promise(() => undefined));
    await renderWithI18n(<CharterRoute />);
    await page();
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockRerun).toHaveBeenCalledTimes(1));
    const before = mockCalls.length;
    const busy = (button(CONTINUE).props.accessibilityState as { busy?: boolean }).busy;
    await fireEvent.press(button(CONTINUE));
    // Idle, a second press sends the acceptances again.
    expect({ busy, sentAgain: mockCalls.length - before }).toEqual({ busy: true, sentAgain: 0 });
  });

  it('a member whose texts cannot be read can still sign out (S0-78: Sign out is on the page)', async () => {
    const answers = served();
    mockRespond = (call) =>
      call.name === 'get_my_account_state' ? Promise.resolve(noAnswer) : answers(call);
    await renderWithI18n(<CharterRoute />);
    expect(await screen.findByText(NO_CONNECTION)).toBeOnTheScreen();
    await fireEvent.press(button(SIGN_OUT));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('Sign out answers the first press and ignores a second while it runs', async () => {
    mockUnregisterPush.mockClear();
    mockUnregisterPush.mockImplementationOnce(() => new Promise(() => undefined));
    await renderWithI18n(<CharterRoute />);
    await page();
    await fireEvent.press(button(SIGN_OUT));
    await waitFor(() => expect(mockUnregisterPush).toHaveBeenCalledTimes(1));
    const state = button(SIGN_OUT).props.accessibilityState as { busy?: boolean };
    await fireEvent.press(button(SIGN_OUT));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect({ busy: state.busy, runs: mockUnregisterPush.mock.calls.length }).toEqual({
      busy: true,
      runs: 1,
    });
    // Nothing is accepted for a member who is leaving.
    expect(box(ACCEPT)).toBeDisabled();
  });

  it('Continue works again when the boot run does not let the member on', async () => {
    mockRerun.mockImplementation(() => Promise.resolve({ kind: 'unreachable' }));
    await renderWithI18n(<CharterRoute />);
    await page();
    await tickBoth();
    await fireEvent.press(button(CONTINUE));
    await waitFor(() => expect(mockRerun).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button(CONTINUE)).toBeEnabled());
  });
});
