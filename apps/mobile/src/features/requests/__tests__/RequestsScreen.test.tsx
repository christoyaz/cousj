// M13, the Requests tab (05 M13 as amended by S0-69, S0-99, S0-107, S0-109; the S8-Requests boards): one
// list with the sections To answer, Sent and History, in that order; the states of 05 §4.1. The cards
// themselves are tested in RequestCards.test.tsx; here, what the screen adds. Fictitious personas only.
import { tokens } from '@cousj/design-tokens';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { cousjTheme } from '../../../theme/theme';
import { RequestsScreen, type RequestsScreenProps } from '..';

const hidden = { includeHiddenElements: true } as const;
const toCst = (departureAt: string) =>
  ({ departureAt, campusCode: 'CST', campus: 'CST Mar Roukoz', direction: 'to_campus' }) as const;
const READY = {
  status: 'ready',
  toAnswer: [
    {
      kind: 'request',
      id: 'req-1',
      otherMember: { name: 'Maya Khoury', verified: true },
      trip: toCst('2026-10-12T04:20:00Z'),
      extraMinutes: 3,
      campusEtaAt: '2026-10-12T04:55:00Z',
    },
  ],
  sent: [
    {
      kind: 'rideRequest',
      id: 'pin-1',
      area: 'Jal el Dib',
      campus: 'CST Mar Roukoz',
      direction: 'to_campus',
      at: '2026-10-12T04:55:00Z',
    },
    {
      kind: 'request',
      id: 'req-9',
      otherMember: { name: 'Georges Abi Nader', verified: true },
      trip: toCst('2026-10-14T04:30:00Z'),
    },
  ],
  history: [
    {
      id: 'h-1',
      otherMember: { name: 'Karim Haddad', verified: true },
      outcome: 'acceptedByThem',
      at: '2026-10-09T05:00:00Z',
    },
  ],
} as const satisfies RequestsScreenProps['state'];
const EMPTY = { status: 'ready', toAnswer: [], sent: [], history: [] } as const;

function props(state: RequestsScreenProps['state'], busyId?: string): RequestsScreenProps {
  return {
    state,
    busyId,
    onOpen: jest.fn(),
    onWithdraw: jest.fn(),
    onRemoveRideRequest: jest.fn(),
    onFindRide: jest.fn(),
    onRetry: jest.fn(),
    onHelp: jest.fn(),
  };
}

describe('RequestsScreen: loading, error and empty (05 M13 States, §4.1)', () => {
  it('a failed first load has Get help, which calls onHelp (B26)', async () => {
    const p = props({ status: 'error' });
    await renderWithI18n(<RequestsScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(p.onHelp).toHaveBeenCalledTimes(1);
  });

  afterEach(() => jest.useRealTimers());

  it('loads with skeleton rows, said as "Loading Requests" after 300 ms', async () => {
    jest.useFakeTimers();
    await renderWithI18n(<RequestsScreen {...props({ status: 'loading' })} />);
    await act(() => jest.advanceTimersByTime(300));
    expect(screen.getByLabelText('Loading Requests')).toBeOnTheScreen();
  });

  it('a failed first load says so and retries with Try again', async () => {
    const p = props({ status: 'error' });
    await renderWithI18n(<RequestsScreen {...p} />);
    expect(screen.getByText("Something went wrong. Your requests didn't load.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });

  it('all three sections empty: the one empty state with Find a ride, no section titles', async () => {
    const p = props(EMPTY);
    await renderWithI18n(<RequestsScreen {...p} />);
    expect(
      screen.getByText('No requests. Requests you send and invites you receive appear here.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('requests.empty-tile', hidden)).toBeTruthy();
    expect(screen.queryAllByRole('header')).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Find a ride' }));
    expect(p.onFindRide).toHaveBeenCalledTimes(1);
  });

  it('an empty To answer or Sent shows its own line; Find a ride only under Sent', async () => {
    const p = props({ ...EMPTY, history: READY.history });
    await renderWithI18n(<RequestsScreen {...p} />);
    expect(screen.getByText('Nothing to answer.')).toBeOnTheScreen();
    expect(screen.getByText("You haven't sent any requests.")).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Find a ride' })).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Find a ride' }));
    expect(p.onFindRide).toHaveBeenCalledTimes(1);
  });

  // Without the callback no button is drawn: a dead link is not allowed (07 §5.11).
  it('draws no Find a ride, on the empty screen or under an empty Sent, when there is none to give', async () => {
    const rest = props(EMPTY);
    delete rest.onFindRide;
    await renderWithI18n(<RequestsScreen {...rest} />);
    expect(
      screen.getByText('No requests. Requests you send and invites you receive appear here.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Find a ride' })).toBeNull();
    await renderWithI18n(<RequestsScreen {...rest} state={{ ...EMPTY, history: READY.history }} />);
    expect(screen.getByText("You haven't sent any requests.")).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Find a ride' })).toBeNull();
  });

  // 05 §4.8's test IDs: the page is `requests` on the board's grey page, the empty state `requests.empty`.
  it.each([
    ['empty', EMPTY],
    ['with rows', READY],
  ] as const)('is the grey `requests` page (%s)', async (_, state) => {
    await renderWithI18n(<RequestsScreen {...props(state)} />);
    expect(screen.getByTestId('requests')).toHaveStyle({
      backgroundColor: cousjTheme.colors.background,
    });
  });

  it('shows no History title while History is empty', async () => {
    await renderWithI18n(<RequestsScreen {...props({ ...READY, history: [] })} />);
    expect(screen.getByRole('header', { name: 'Sent' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'History' })).toBeNull();
  });
});

describe('RequestsScreen: the sections and their actions (S0-69, S0-99, S0-107)', () => {
  it('lists To answer, Sent and History in that order, as section titles', async () => {
    await renderWithI18n(<RequestsScreen {...props(READY)} />);
    const text = (node: { children: unknown[] }) =>
      node.children.filter((child) => typeof child === 'string').join('');
    expect(screen.getAllByRole('header').map(text)).toEqual(['To answer', 'Sent', 'History']);
    expect(screen.getByText('Accepted your request · Fri 9 Oct')).toBeOnTheScreen();
  });

  it('a To answer card opens its own request', async () => {
    const p = props(READY);
    await renderWithI18n(<RequestsScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: /^Maya Khoury, Verified, Asks/ }));
    expect(p.onOpen).toHaveBeenCalledWith('req-1');
  });

  it('Remove my request removes the ride request; Withdraw withdraws the sent request', async () => {
    const p = props(READY);
    await renderWithI18n(<RequestsScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove my request' }));
    expect(p.onRemoveRideRequest).toHaveBeenCalledWith('pin-1');
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw' }));
    expect(p.onWithdraw).toHaveBeenCalledWith('req-9');
    expect(p.onRemoveRideRequest).toHaveBeenCalledTimes(1);
  });

  it('while its call runs, that Sent action is busy and disabled, the others are not', async () => {
    await renderWithI18n(<RequestsScreen {...props(READY, 'req-9')} />);
    const withdraw = screen.getByRole('button', { name: 'Withdraw' });
    expect(withdraw).toBeBusy();
    expect(withdraw).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove my request' })).toBeEnabled();
  });
});

describe('RequestsScreen: every visible string is a key (05 §13.2 pseudo-locale)', () => {
  it.each([
    ['the sections', READY],
    ['the empty sections', { ...EMPTY, history: READY.history }],
    ['the empty screen', EMPTY],
  ] as const)('%s show no text outside the catalogue', async (_, state) => {
    await renderWithI18n(<RequestsScreen {...props(state)} />, { pseudo: true });
    const words = visibleTexts().filter((text) => !/^\p{Co}*$/u.test(text));
    expect(words.length).toBeGreaterThan(0);
    const given = /^(Maya Khoury|Georges Abi Nader|Karim Haddad)\s?$/;
    const initials = /^(MK|GN|KH)$/; // the avatars' (07 §5.13)
    expect(
      words.filter((text) => !text.startsWith('[') && !given.test(text) && !initials.test(text)),
    ).toEqual([]);
  });

  it('shows an invite before its pickup is known, and one I sent as my invite', async () => {
    const otherMember = { name: 'Maya Khoury', verified: false };
    const trip = {
      departureAt: '2026-10-12T04:30:00.000Z',
      campusCode: 'CST',
      campus: 'CST Mar Roukoz',
      direction: 'to_campus' as const,
    };
    const p = props({
      status: 'ready',
      toAnswer: [{ kind: 'invite', id: 'inv-1', otherMember, trip }],
      sent: [{ kind: 'invite', id: 'inv-2', otherMember, trip }],
      history: [],
    });
    await renderWithI18n(<RequestsScreen {...p} />);
    expect(screen.getByText('Invites you · Mon 12 Oct, to CST')).toBeOnTheScreen();
    expect(screen.getByText('Your invite · Mon 12 Oct, to CST')).toBeOnTheScreen();
    expect(visibleTexts().join(' ')).not.toMatch(/Pickup|Invalid|NaN/);
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw' }));
    expect(p.onWithdraw).toHaveBeenCalledWith('inv-2');
  });

  it('draws the section headings as card titles (issue 1418, system-11)', async () => {
    await renderWithI18n(<RequestsScreen {...props(READY)} />);
    expect(screen.getByText('Sent')).toHaveStyle({
      fontSize: tokens.font.role.cardTitle.ios.fontSize,
    });
  });
});
