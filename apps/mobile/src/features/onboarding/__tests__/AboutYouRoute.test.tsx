// M06b wired to the server (05 M06b, S0-141, S0-124b; B24): the connected page reads the member's profile, the
// faculties and the active campuses, shows what the profile already holds as chosen, and saves both with
// update_my_profile, then leaves for the index. A member whose profile already holds both skips the page (the
// USJ sign-in gave them). The Supabase client is a fake that answers as postgrest-js does. Fictitious data.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { setConnection } from '../../../lib/connection';
import { renderWithI18n } from '../../../test/render';
import type { BootState } from '../../boot/boot-machine';
import { AboutYouRoute } from '../screens/AboutYouRoute';

// The profile barrel also holds routes that reach the app's client and its AsyncStorage session store (B24):
// AsyncStorage's own Jest stand-in, as the onboarding screens' suites take it. Nothing here calls it.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: unknown; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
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
    // The campuses are a table read (api-client's listCampuses): select, eq, order, then the abort signal.
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        abortSignal: (signal: AbortSignal) => {
          const call = { name: `list_${table}`, args: undefined, signal };
          mockCalls.push(call);
          return mockRespond(call);
        },
      };
      return chain;
    },
  }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
}));

// The boot gate's re-run (B24), whose answer the tests set.
const mockRerun = jest.fn<Promise<BootState | null>, []>();
jest.mock('../../boot', () => ({ useBoot: () => ({ state: null, retry: mockRerun }) }));

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, status: number, detail: object = {}): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: JSON.stringify(detail) },
  status,
});

const C1 = '7c000000-0000-4000-8000-000000000001';
const C2 = '7c000000-0000-4000-8000-000000000002';
const campus = (id: string, code: string, name: string, sort: number) => ({
  id,
  code,
  name,
  short_name: name,
  aliases: [],
  address: 'Fixture road',
  sort,
});
const FACULTIES = [
  { code: 'FTEST', name: 'Faculty of Testing', kind: 'faculty', campus_id: null },
  { code: 'SFIX', name: 'School of Fixtures', kind: 'school', campus_id: null },
];
const CAMPUSES = [campus(C1, 'CTA', 'Campus One', 1), campus(C2, 'CTB', 'Campus Two', 2)];

const profile = (faculty: { code: string; name: string } | null, homeCampusId: string | null) => ({
  id: '5b000000-0000-4000-8000-000000000001',
  first_name: 'Yara',
  last_name: 'Rizk',
  email: 'yara.rizk@net.demo.usj.test',
  verified: false,
  faculty,
  home_campus_id: homeCampusId,
  is_demo: false,
});

function served(held: ReturnType<typeof profile>) {
  return ({ name, args }: Call): Promise<Answer> => {
    switch (name) {
      case 'get_my_profile':
        return Promise.resolve(ok(held));
      case 'list_faculties':
        return Promise.resolve(ok(FACULTIES));
      case 'list_campuses':
        return Promise.resolve(ok(CAMPUSES));
      case 'update_my_profile': {
        const given = args as { p_faculty_code: string; p_home_campus_id: string };
        const picked = FACULTIES.find(({ code }) => code === given.p_faculty_code);
        return Promise.resolve(
          ok(
            profile(
              picked === undefined ? null : { code: picked.code, name: picked.name },
              given.p_home_campus_id,
            ),
          ),
        );
      }
      default:
        return Promise.reject(new Error(`unexpected ${name}`));
    }
  };
}

const sent = () => mockCalls.map(({ name, args }) => ({ name, args }));
const writes = () => sent().filter(({ name }) => name === 'update_my_profile');
const CONTINUE = 'Continue';
type Which = 'faculty' | 'campus';
const openList = async (which: Which) =>
  fireEvent.press(await screen.findByTestId(`about-you-${which}-field`));
const close = () => fireEvent.press(screen.getByRole('button', { name: 'Close' }));
/** Opens the field's sheet and takes the option. */
async function pick(which: Which, name: string) {
  await openList(which);
  await fireEvent.press(screen.getByRole('radio', { name }));
}
/** The field holds that choice; with none, its placeholder. */
const holds = (title: 'Faculty' | 'Campus', name: string) =>
  screen.findByRole('button', { name: `${title}, ${name}` });

beforeEach(() => {
  mockCalls.length = 0;
  mockReplace.mockClear();
  mockPush.mockClear();
  mockRerun.mockReset();
  mockRerun.mockResolvedValue({ kind: 'active', offline: false });
  mockRespond = served(profile(null, null));
});

describe('AboutYouRoute: M06b reads and saves (05 M06b, S0-141)', () => {
  afterEach(async () => {
    await act(() => setConnection({ offline: false }));
  });

  it('a member with neither: shows both lists with nothing chosen and Continue grey', async () => {
    await renderWithI18n(<AboutYouRoute />);
    expect(await screen.findByRole('header', { name: 'About you' })).toBeOnTheScreen();
    expect(await holds('Faculty', 'Choose your faculty')).toBeOnTheScreen();
    expect(await holds('Campus', 'Choose your campus')).toBeOnTheScreen();
    await openList('faculty');
    expect(screen.getByRole('radio', { name: 'Faculty of Testing' })).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
    await close();
    await openList('campus');
    expect(screen.getByRole('radio', { name: 'Campus One' })).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
    await close();
    expect(screen.getByRole('button', { name: CONTINUE })).toBeDisabled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('choosing both and Continue sends update_my_profile with both, then leaves for the index', async () => {
    await renderWithI18n(<AboutYouRoute />);
    await pick('faculty', 'School of Fixtures');
    await pick('campus', 'Campus Two');
    expect(await holds('Faculty', 'School of Fixtures')).toBeOnTheScreen();
    expect(await holds('Campus', 'Campus Two')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(writes()).toEqual([
      { name: 'update_my_profile', args: { p_faculty_code: 'SFIX', p_home_campus_id: C2 } },
    ]);
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('the sign-in gave the faculty only: it shows chosen, and the campus is still needed', async () => {
    mockRespond = served(profile({ code: 'FTEST', name: 'Faculty of Testing' }, null));
    await renderWithI18n(<AboutYouRoute />);
    expect(await holds('Faculty', 'Faculty of Testing')).toBeOnTheScreen();
    await screen.findByTestId('about-you-campus-field');
    expect(screen.getByRole('button', { name: CONTINUE })).toBeDisabled();
    await pick('campus', 'Campus One');
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(writes()).toEqual([
      { name: 'update_my_profile', args: { p_faculty_code: 'FTEST', p_home_campus_id: C1 } },
    ]);
  });

  it('the sign-in gave both: the page is skipped, nothing is shown or sent', async () => {
    mockRespond = served(profile({ code: 'FTEST', name: 'Faculty of Testing' }, C1));
    await renderWithI18n(<AboutYouRoute />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(writes()).toEqual([]);
  });

  it('a refusal shows its sentence, stays on the page, and Continue works again', async () => {
    const answers = served(profile(null, null));
    mockRespond = (call) =>
      call.name === 'update_my_profile'
        ? Promise.resolve(raised('invalid_input', 400, { field: 'home_campus_id', rule: 'one_of' }))
        : answers(call);
    await renderWithI18n(<AboutYouRoute />);
    await pick('faculty', 'Faculty of Testing');
    await pick('campus', 'Campus One');
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE }));
    expect(
      await screen.findByText("Something here isn't valid. Check it and try again."),
    ).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: CONTINUE })).toBeEnabled();
  });

  it.each([
    ['says Before you start is not finished: goes there', 'needsOnboarding', true],
    ['still says active: stays, with the sentence', 'active', false],
  ] as const)(
    'refused with account_inactive, the boot runs again and %s',
    async (_, kind, leaves) => {
      const answers = served(profile(null, null));
      mockRespond = (call) =>
        call.name === 'update_my_profile'
          ? Promise.resolve(raised('account_inactive', 403, { reason: 'onboarding_incomplete' }))
          : answers(call);
      mockRerun.mockResolvedValue({ kind, offline: false });
      await renderWithI18n(<AboutYouRoute />);
      await pick('faculty', 'Faculty of Testing');
      await pick('campus', 'Campus One');
      await fireEvent.press(screen.getByRole('button', { name: CONTINUE }));
      await waitFor(() => expect(mockRerun).toHaveBeenCalledTimes(1));
      if (leaves) {
        await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/charter'));
      } else {
        expect(await screen.findByText("Your account can't do this right now.")).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: CONTINUE })).toBeEnabled();
        expect(mockReplace).not.toHaveBeenCalled();
      }
    },
  );

  it('while it saves, Continue is busy and a second press sends nothing more', async () => {
    const answers = served(profile(null, null));
    let release: (() => void) | undefined;
    mockRespond = (call) =>
      call.name === 'update_my_profile'
        ? new Promise<Answer>((resolve) => {
            release = () => resolve(answers(call));
          })
        : answers(call);
    await renderWithI18n(<AboutYouRoute />);
    await pick('faculty', 'Faculty of Testing');
    await pick('campus', 'Campus One');
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE }));
    await waitFor(() => expect(screen.getByRole('button', { name: CONTINUE })).toBeBusy());
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE }));
    expect(writes()).toHaveLength(1);
    await act(async () => {
      release?.();
      await Promise.resolve();
    });
  });

  it('a profile that cannot be read is S-ERR with Try again, which reads it again', async () => {
    const answers = served(profile(null, null));
    let failing = true;
    mockRespond = (call) =>
      call.name === 'get_my_profile' && failing
        ? Promise.resolve({
            data: null,
            error: { message: 'TypeError: Network request failed' },
            status: 0,
          })
        : answers(call);
    await renderWithI18n(<AboutYouRoute />);
    expect(
      await screen.findByText('No connection. Check your network and try again.'),
    ).toBeOnTheScreen();
    failing = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await openList('campus');
    expect(screen.getByRole('radio', { name: 'Campus One' })).toBeOnTheScreen();
  });

  it('a campus list that cannot be read is S-ERR in its group; the faculties stay and Try again reads it again', async () => {
    const answers = served(profile(null, null));
    let failing = true;
    mockRespond = (call) =>
      call.name === 'list_campuses' && failing
        ? Promise.resolve({
            data: null,
            error: { message: 'TypeError: Network request failed' },
            status: 0,
          })
        : answers(call);
    await renderWithI18n(<AboutYouRoute />);
    await openList('faculty');
    expect(screen.getByRole('radio', { name: 'Faculty of Testing' })).toBeOnTheScreen();
    await close();
    expect(
      await screen.findByText('No connection. Check your network and try again.'),
    ).toBeOnTheScreen();
    failing = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await openList('campus');
    expect(screen.getByRole('radio', { name: 'Campus One' })).toBeOnTheScreen();
  });

  it('no faculty to choose from: goes on to the index with nothing saved, never a dead end', async () => {
    const answers = served(profile(null, null));
    mockRespond = (call) =>
      call.name === 'list_faculties' ? Promise.resolve(ok([])) : answers(call);
    await renderWithI18n(<AboutYouRoute />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(writes()).toEqual([]);
  });

  it('no faculty to choose from, but the member holds one: stays, and the campus can be saved', async () => {
    const answers = served(profile({ code: 'FOLD', name: 'Faculty Kept' }, null));
    mockRespond = (call) =>
      call.name === 'list_faculties' ? Promise.resolve(ok([])) : answers(call);
    await renderWithI18n(<AboutYouRoute />);
    await pick('campus', 'Campus One');
    expect(await holds('Faculty', 'Faculty Kept')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: CONTINUE })).toBeEnabled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('with a closed home campus and no campus checked, Continue is grey (05 M06b, S0-141)', async () => {
    // The home campus is not in the list of active campuses (C1, C2); no faculty yet, so the page shows.
    mockRespond = served(profile(null, '7c000000-0000-4000-8000-00000000dead'));
    await renderWithI18n(<AboutYouRoute />);
    await pick('faculty', 'Faculty of Testing');
    await openList('campus');
    const campusChecked = ['Campus One', 'Campus Two'].some(
      (name) => screen.queryByRole('radio', { name, checked: true }) !== null,
    );
    expect(campusChecked).toBe(false);
    expect(screen.getByRole('button', { name: CONTINUE })).toBeDisabled();
  });

  it('offline, the page says so before Continue is pressed (05 §4.1 S-OFF)', async () => {
    await renderWithI18n(<AboutYouRoute />);
    await openList('campus');
    expect(screen.getByRole('radio', { name: 'Campus One' })).toBeOnTheScreen();
    await close();
    await act(() => setConnection({ offline: true }));
    expect(screen.getByText(/You're offline\./)).toBeOnTheScreen();
  });
});
