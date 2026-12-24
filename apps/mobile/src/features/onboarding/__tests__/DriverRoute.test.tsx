// M08 wired to the server (05 §5 M08, S0-81; §6.1; B24): the connected "Before you drive" page. Confirm sends
// the two statements and the wording version they were shown in (08 §20.8, driver_licence_insurance@v1)
// through the first-run submit's submitDriverStatements, with 05 §6.1's 10 s; while it runs Confirm is busy
// and the boxes are locked. Once recorded the page goes back to the trip being written, or to the index when
// there is no page to go back to; a refusal shows its sentence in a snackbar and unlocks the boxes. A page
// left while Confirm runs aborts the call and drops its answer. The Supabase client is a fake that answers as
// postgrest-js does. Queried by role and name.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { renderWithI18n } from '../../../test/render';
import type * as BootHref from '../../boot/boot-href';
import { expectTouchTarget } from '../../../test/touch-target';
import { DRIVER_WORDING_VERSION } from '../driver-wording';
import { DriverRoute } from '../screens/DriverRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: unknown; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockBack = jest.fn<undefined, []>();
const mockReplace = jest.fn<undefined, [string]>();
let mockCanGoBack = true;

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));

// The real expo-router (the theme provider uses it), with a router whose moves the tests read.
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ back: mockBack, replace: mockReplace, canGoBack: () => mockCanGoBack }),
}));

// The gate's useBoot is a stand-in: first-run-boot.test.tsx runs the page under the real one.
jest.mock('../../boot', () => ({
  isAllowed: jest.requireActual<typeof BootHref>('../../boot/boot-href').isAllowed,
  useBoot: () => ({
    state: null,
    retry: () => Promise.resolve({ kind: 'active', offline: false }),
  }),
}));

const TITLE = 'Before you drive';
const LICENCE = 'I hold a valid driving licence';
const INSURED = 'The car I drive is insured';
const CONFIRM = 'Confirm';
const NO_CONNECTION = 'No connection. Check your network and try again.';
const INVALID = "Something here isn't valid. Check it and try again.";

const DRIVER_V1 = 'driver_licence_insurance@v1';
const VALID_UNTIL = '2027-12-03T10:00:00+00:00';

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
/** attest_driver's answer, as the migration builds it. */
const attested = ok({ driver_attested: true, valid_until: VALID_UNTIL });

/** A call that waits until its signal ends it, as a fetch with no answer does, then answers `answer`. */
const untilAborted =
  (answer: Answer) =>
  ({ signal }: Call): Promise<Answer> =>
    new Promise<Answer>((resolve) => {
      signal.addEventListener('abort', () => resolve(answer));
    });

const sent = () => mockCalls.map(({ name, args }) => ({ name, args }));
const box = (name: string) => screen.getByRole('checkbox', { name });
const confirm = () => screen.getByRole('button', { name: CONFIRM });

async function tickBothAndConfirm() {
  await fireEvent.press(box(LICENCE));
  await fireEvent.press(box(INSURED));
  await fireEvent.press(confirm());
}

beforeEach(() => {
  mockCalls.length = 0;
  mockRespond = () => Promise.resolve(attested);
  mockBack.mockClear();
  mockReplace.mockClear();
  mockCanGoBack = true;
});

/** Each definition of private.attestation_version, with its dollar-quoted body as group 2. */
const DEFINITION =
  /create\s+(?:or\s+replace\s+)?function\s+"?private"?\s*\.\s*"?attestation_version"?\s*\([^)]*\)[\s\S]*?\bas\s+(\$\w*\$)([\s\S]*?)\1/gi;

/**
 * The driver statements' versions in the body of the newest private.attestation_version, given the
 * migrations' SQL texts in name order (08 §20.8: a new wording is a forward migration that replaces that
 * function). Every 'driver_licence_insurance@…' literal of that body counts, however its case is written;
 * a version quoted anywhere else (a later backfill, a comment) does not. The test wants exactly one, so a
 * body with none or two fails here: loud, never silent.
 */
const driverVersions = (texts: readonly string[]): string[] => {
  const bodies = texts.flatMap((text) => [...text.matchAll(DEFINITION)].map((match) => match[2]));
  return [...(bodies.at(-1) ?? '').matchAll(/'(driver_licence_insurance@[^']+)'/g)].flatMap(
    (match) => (match[1] === undefined ? [] : [match[1]]),
  );
};

/** A migration that replaces private.attestation_version with `cases` as its case's branches. */
const replaces = (cases: string): string => `create or replace function private.attestation_version(
  p_kind public.attestation_kind) returns text
language sql immutable security definer set search_path = ''
as $$
  select case p_kind
    ${cases}
  end
$$;`;

describe("M08's wording version (08 §20.8)", () => {
  it('is driver_licence_insurance@v1', () => {
    expect(DRIVER_WORDING_VERSION).toBe(DRIVER_V1);
  });

  it("is the version the newest migration's private.attestation_version gives the driver statements", () => {
    // A forward migration that changes the wording's version fails here until the app shows the new text.
    const dir = join(__dirname, '../../../../../../supabase/migrations');
    const versions = driverVersions(
      readdirSync(dir)
        .filter((file) => file.endsWith('.sql'))
        .sort()
        .map((file) => readFileSync(join(dir, file), 'utf8')),
    );
    expect(versions).toEqual([DRIVER_WORDING_VERSION]);
  });

  it('sees a newer version however the migration writes its case (review r1 F1)', () => {
    const v1 = replaces("when 'driver_licence_insurance' then 'driver_licence_insurance@v1'");
    // Valid SQL that the case's shape alone would miss: a cast, capitals, the version on its own line.
    for (const v2 of [
      "when 'driver_licence_insurance'::public.attestation_kind then 'driver_licence_insurance@v2'",
      "WHEN 'driver_licence_insurance' THEN 'driver_licence_insurance@v2'",
      "when 'driver_licence_insurance'\n      then 'driver_licence_insurance@v2'",
    ]) {
      expect(driverVersions([v1, replaces(v2)])).toEqual(['driver_licence_insurance@v2']);
    }
  });

  it('reads only the newest function, not an older version quoted after it (review r1 N1)', () => {
    const v2 = replaces("when 'driver_licence_insurance' then 'driver_licence_insurance@v2'");
    // A later migration's backfill, and a comment further down the same file, that quote the old version.
    const backfill =
      "update public.attestations set valid_until = now() where text_version = 'driver_licence_insurance@v1';";
    const note = "-- the old wording, 'driver_licence_insurance@v1', expires at its valid_until";
    expect(driverVersions([v2, backfill])).toEqual(['driver_licence_insurance@v2']);
    expect(driverVersions([`${v2}\n${note}`])).toEqual(['driver_licence_insurance@v2']);
  });

  it('gives no single version when the newest function quotes none or two (review r1 N1)', () => {
    const v1 = replaces("when 'driver_licence_insurance' then 'driver_licence_insurance@v1'");
    // A replacement that reads the version from elsewhere, and one whose body also quotes the old version.
    const none = replaces("when 'driver_licence_insurance' then private.driver_version()");
    const two = replaces(
      "-- was 'driver_licence_insurance@v1'\n    when 'driver_licence_insurance' then 'driver_licence_insurance@v2'",
    );
    expect(driverVersions([v1, none])).toEqual([]);
    expect(driverVersions([v1, two])).toHaveLength(2);
  });
});

describe('DriverRoute: M08 Confirm (05 M08, S0-81; §6.1)', () => {
  it('shows "Before you drive" and sends nothing before Confirm', async () => {
    await renderWithI18n(<DriverRoute />);
    expect(screen.getByRole('header', { name: TITLE })).toBeOnTheScreen();
    expect(confirm()).toBeDisabled();
    expect(mockCalls).toHaveLength(0);
  });

  it('Confirm sends both statements at the wording version shown, once', async () => {
    await renderWithI18n(<DriverRoute />);
    await tickBothAndConfirm();
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual([
      {
        name: 'attest_driver',
        args: { p_has_licence: true, p_has_insurance: true, p_version: DRIVER_V1 },
      },
    ]);
  });

  it('while Confirm runs, Confirm is busy and the boxes are locked', async () => {
    let answer: (value: Answer) => void = () => undefined;
    mockRespond = () =>
      new Promise<Answer>((resolve) => {
        answer = resolve;
      });
    await renderWithI18n(<DriverRoute />);
    await tickBothAndConfirm();
    await waitFor(() => expect(confirm()).toBeBusy());
    expect(confirm()).toBeDisabled();
    expect(box(LICENCE)).toBeDisabled();
    expect(box(INSURED)).toBeDisabled();
    expect(mockBack).not.toHaveBeenCalled();
    await act(async () => {
      answer(attested);
      await Promise.resolve();
    });
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
  });

  it('once recorded, goes back to the page that opened it (the trip being written)', async () => {
    await renderWithI18n(<DriverRoute />);
    await tickBothAndConfirm();
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('once recorded with no page to go back to, goes to the index', async () => {
    mockCanGoBack = false;
    await renderWithI18n(<DriverRoute />);
    await tickBothAndConfirm();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it.each([
    [true, 'the page that opened it'],
    [false, 'the index, when nothing did'],
  ])('has the back control (S0-79): canGoBack %s, to %s, with nothing sent', async (can) => {
    mockCanGoBack = can;
    await renderWithI18n(<DriverRoute />);
    const back = screen.getByRole('button', { name: 'Back' });
    expectTouchTarget(back);
    await fireEvent.press(back);
    expect(mockBack).toHaveBeenCalledTimes(can ? 1 : 0);
    expect(mockReplace.mock.calls).toEqual(can ? [] : [['/']]);
    expect(sent()).toEqual([]);
  });

  it('a refusal shows its sentence in a snackbar, stays on the page and unlocks the boxes', async () => {
    mockRespond = () =>
      Promise.resolve(raised('invalid_input', 400, { field: 'version', rule: 'stale_version' }));
    await renderWithI18n(<DriverRoute />);
    await tickBothAndConfirm();
    expect(await screen.findByText(INVALID)).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(box(LICENCE)).toBeEnabled();
    expect(box(LICENCE)).toBeChecked();
    expect(box(INSURED)).toBeChecked();
    expect(confirm()).toBeEnabled();
    expect(confirm()).not.toBeBusy();
  });

  it('words an answer it cannot read as the unknown error, with M08 as its code', async () => {
    mockRespond = () => Promise.resolve(ok({ driver_attested: 'yes' }));
    await renderWithI18n(<DriverRoute />);
    await tickBothAndConfirm();
    expect(
      await screen.findByText('Something went wrong. Try again, or contact help with code M08.'),
    ).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('aborts Confirm when the page is left before it answers, and drops the answer', async () => {
    mockRespond = untilAborted(attested);
    const view = await renderWithI18n(<DriverRoute />);
    await tickBothAndConfirm();
    const [write] = mockCalls;
    expect(write?.name).toBe('attest_driver');
    expect(write?.signal.aborted).toBe(false);
    await view.unmount();
    expect(write?.signal.aborted).toBe(true);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  describe('with fake timers', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('gives Confirm 10 s (05 §6.1), then words it as no connection and unlocks the boxes', async () => {
      mockRespond = untilAborted(noAnswer);
      await renderWithI18n(<DriverRoute />);
      await tickBothAndConfirm();
      const [write] = mockCalls;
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
      expect(box(LICENCE)).toBeEnabled();
      expect(confirm()).toBeEnabled();
      expect(mockBack).not.toHaveBeenCalled();
    });
  });
});
