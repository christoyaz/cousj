// M41, the opener takes a contest back (05 M41 writes `withdraw_contest(dispute_id)`; B38 leftovers): a seat that is
// under review shows "Withdraw the contest" to the member who opened the contest, and only to them. The dispute id
// comes from the disputes table, which RLS shows to the contest's own parties; the answer of get_trip_wrap_up carries
// none. The Supabase client is a fake with `rpc` and the one table read.
import {
  createElement,
  Fragment,
  useEffect,
  useImperativeHandle,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { WrapUpHost } from '../screens/WrapUpHost';

type Answer = { data: unknown; error: unknown; status: number };

const mockRpcCalls: { name: string; args: Record<string, unknown> }[] = [];
const mockTableCalls: { table: string; select: string; filters: [string, unknown][] }[] = [];
let mockRespond: (name: string, args: Record<string, unknown>) => Promise<Answer>;
let mockDisputes: () => Answer;

function MockBottomSheetModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  __esModule: true,
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));
// The clock sits after the arrival and inside the contest window of the seats below (no-show contest until 23:00).
const mockNow = new Date('2026-12-18T08:25:00+02:00');
jest.mock('../useNow', () => ({ useNow: () => mockNow }));
// The passenger's money lines have their own test; here only who gets them.
jest.mock('../../wallet/components/ArrivalWalletNote', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { ArrivalWalletNote: () => createElement(View, { testID: 'money' }) };
});
let mockKeys = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        mockRpcCalls.push({ name, args });
        return mockRespond(name, args);
      },
    }),
    from: (table: string) => ({
      select: (select: string) => {
        const call = { table, select, filters: [] as [string, unknown][] };
        mockTableCalls.push(call);
        const builder = {
          eq: (column: string, value: unknown) => {
            call.filters.push([column, value]);
            return builder;
          },
          in: (column: string, value: unknown) => {
            call.filters.push([column, value]);
            return builder;
          },
          abortSignal: () => Promise.resolve(mockDisputes()),
        };
        return builder;
      },
    }),
  }),
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const DISPUTE = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const T = (hhmm: string) => `2026-12-18T${hhmm}:00+02:00`;

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: '{}' },
  status,
});

const UNDER_REVIEW = {
  booking_id: BOOKING,
  status: 'disputed',
  arrival: null,
  late: null,
  no_show: { by: 'passenger', at: T('07:52'), contest_until: T('23:00'), status: 'disputed' },
  rider: {
    id: '5b000000-0000-4000-8000-000000000003',
    first_name: 'Jad',
    last_name: 'Tannous',
    verified: true,
  },
};
const wrapUp = (seats: unknown[]) => ({
  trip_id: TRIP,
  trip_status: 'arrived',
  arrived_at: T('08:21'),
  bookings: seats,
});
const row = (over: Record<string, unknown> = {}) => ({
  id: DISPUTE,
  trip_id: TRIP,
  booking_id: BOOKING,
  subject: 'passenger_no_show',
  opened_role: 'passenger',
  status: 'open',
  ...over,
});

const renderHost = (viewer: 'driver' | 'passenger') =>
  renderWithI18n(
    <WrapUpHost
      tripId={TRIP}
      status="arrived"
      viewer={viewer}
      direction="to_campus"
      campus="CST"
      closed={false}
      onDone={jest.fn()}
    />,
  );
const WITHDRAW = { name: 'Withdraw the contest' };
// Lets the answer of the disputes read land before a test asserts that something is absent.
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const withdrawNow = async () => {
  await fireEvent.press(await screen.findByRole('button', { name: /^Withdraw the contest/ }));
  await fireEvent.press(screen.getByRole('button', { name: /^Yes, withdraw it/ }));
};

beforeEach(() => {
  mockRpcCalls.length = 0;
  mockTableCalls.length = 0;
  mockDisputes = () => ok([row()]);
  mockRespond = (name) =>
    Promise.resolve(name === 'get_trip_wrap_up' ? ok(wrapUp([UNDER_REVIEW])) : ok({}));
});

describe('WrapUpHost: the money lines (X6)', () => {
  it('are for the passenger alone', async () => {
    await renderHost('passenger');
    expect(await screen.findByTestId('money')).toBeOnTheScreen();
  });

  it('are not drawn for the driver', async () => {
    await renderHost('driver');
    await settle();
    expect(screen.queryByTestId('money')).toBeNull();
  });
});

describe('WrapUpHost: withdrawing a contest (M41)', () => {
  it("reads the trip's open disputes and offers the withdrawal to the member who opened one", async () => {
    await renderHost('passenger');
    expect(await screen.findByRole('button', WITHDRAW)).toBeOnTheScreen();
    expect(mockTableCalls[0]).toEqual({
      table: 'disputes',
      select: 'id,trip_id,booking_id,subject,opened_role,status',
      filters: [
        ['trip_id', TRIP],
        ['status', ['open', 'withdrawn']],
      ],
    });
  });

  it('asks once before it sends: the withdrawal is final, and the line says so', async () => {
    await renderHost('passenger');
    await fireEvent.press(await screen.findByRole('button', WITHDRAW));
    expect(screen.getByText(/you cannot contest it again/)).toBeOnTheScreen();
    expect(mockRpcCalls.filter((c) => c.name === 'withdraw_contest')).toHaveLength(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Keep the contest' }));
    expect(screen.getByRole('button', WITHDRAW)).toBeOnTheScreen();
    expect(screen.queryByText(/you cannot contest it again/)).not.toBeOnTheScreen();
    expect(mockRpcCalls.filter((c) => c.name === 'withdraw_contest')).toHaveLength(0);
  });

  it.each(['driver', 'system'])(
    'offers nothing to the passenger when the contest was opened by the %s side',
    async (openedRole) => {
      mockDisputes = () => ok([row({ opened_role: openedRole })]);
      await renderHost('passenger');
      await screen.findByText('Under review');
      await waitFor(() => expect(mockTableCalls).toHaveLength(1));
      await settle();
      expect(screen.queryByRole('button', WITHDRAW)).not.toBeOnTheScreen();
    },
  );

  it('offers nothing when the disputes cannot be read, and the wrap-up still shows', async () => {
    mockDisputes = () => raised('boom', 500);
    await renderHost('passenger');
    await screen.findByText('Under review');
    await waitFor(() => expect(mockTableCalls).toHaveLength(1));
    await settle();
    expect(screen.queryByRole('button', WITHDRAW)).not.toBeOnTheScreen();
  });

  it('sends withdraw_contest with the dispute id, then reads the result again', async () => {
    let withdrawn = false;
    mockRespond = (name) => {
      if (name === 'withdraw_contest') {
        withdrawn = true;
        return Promise.resolve(
          ok({ dispute_id: DISPUTE, status: 'withdrawn', booking_status: 'no_show' }),
        );
      }
      return Promise.resolve(
        ok(
          wrapUp([
            withdrawn
              ? {
                  ...UNDER_REVIEW,
                  status: 'no_show',
                  no_show: { ...UNDER_REVIEW.no_show, status: 'pending' },
                }
              : UNDER_REVIEW,
          ]),
        ),
      );
    };
    await renderHost('passenger');
    await withdrawNow();
    expect(await screen.findByText('You were marked absent')).toBeOnTheScreen();
    expect(mockRpcCalls.filter((c) => c.name === 'withdraw_contest')).toEqual([
      { name: 'withdraw_contest', args: { p_dispute_id: DISPUTE } },
    ]);
    expect(screen.queryByRole('button', WITHDRAW)).not.toBeOnTheScreen();
  });

  it('shows what the server refused above the seat and keeps the question open', async () => {
    mockRespond = (name) =>
      Promise.resolve(
        name === 'withdraw_contest' ? raised('invalid_state', 409) : ok(wrapUp([UNDER_REVIEW])),
      );
    await renderHost('passenger');
    await withdrawNow();
    expect(await screen.findByTestId('wrapup.withdraw.refusal')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Yes, withdraw it' })).toBeOnTheScreen();
  });

  it('keeps the question open when the disputes cannot be read again after a refusal', async () => {
    let reads = 0;
    mockDisputes = () => {
      reads += 1;
      return reads === 1 ? ok([row()]) : raised('boom', 500);
    };
    mockRespond = (name) =>
      Promise.resolve(
        name === 'withdraw_contest' ? raised('invalid_state', 409) : ok(wrapUp([UNDER_REVIEW])),
      );
    await renderHost('passenger');
    await withdrawNow();
    expect(await screen.findByTestId('wrapup.withdraw.refusal')).toBeOnTheScreen();
    await waitFor(() => expect(reads).toBeGreaterThan(1));
    await settle();
    expect(screen.getByRole('button', { name: 'Yes, withdraw it' })).toBeOnTheScreen();
  });

  it('a second tap while the write runs sends nothing', async () => {
    let release: (answer: Answer) => void = () => undefined;
    mockRespond = (name) =>
      name === 'withdraw_contest'
        ? new Promise<Answer>((resolve) => {
            release = resolve;
          })
        : Promise.resolve(ok(wrapUp([UNDER_REVIEW])));
    await renderHost('passenger');
    await fireEvent.press(await screen.findByRole('button', WITHDRAW));
    const button = screen.getByRole('button', { name: 'Yes, withdraw it' });
    await fireEvent.press(button);
    // The same button stays on the seat, busy, while the write runs: pressing it again sends nothing.
    expect(screen.getByRole('button', { name: 'Yes, withdraw it' })).toBeBusy();
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, withdraw it' }));
    expect(mockRpcCalls.filter((c) => c.name === 'withdraw_contest')).toHaveLength(1);
    // "Keep the contest" cannot be pressed while the write runs: it would look like a cancel, and it is not.
    expect(screen.getByRole('button', { name: 'Keep the contest' })).toBeDisabled();
    await act(async () => {
      release(ok({ dispute_id: DISPUTE, status: 'withdrawn', booking_status: null }));
      await Promise.resolve();
    });
  });

  it("offers the driver the withdrawal of the trip's late-arrival contest on the first marked seat", async () => {
    const late = { minutes: 8, mark: true, mark_status: 'disputed', contest_until: null };
    const seat = (id: string) => ({
      booking_id: id,
      status: 'completed',
      arrival: { at: T('08:21'), source: 'driver_tap' },
      late,
      no_show: null,
      rider: {
        id: '5b000000-0000-4000-8000-000000000003',
        first_name: 'Jad',
        last_name: 'Tannous',
        verified: true,
      },
    });
    mockRespond = () =>
      Promise.resolve(
        ok(
          wrapUp([
            seat('1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e'),
            seat('2b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e'),
          ]),
        ),
      );
    mockDisputes = () =>
      ok([row({ booking_id: null, subject: 'late_arrival', opened_role: 'driver' })]);
    await renderHost('driver');
    expect(await screen.findAllByRole('button', { name: /^Withdraw the contest/ })).toHaveLength(1);
  });
});

describe('WrapUpHost: a withdrawn contest is closed for good (one contest per mark, ever)', () => {
  const RIDER = {
    id: '5b000000-0000-4000-8000-000000000003',
    first_name: 'Jad',
    last_name: 'Tannous',
    verified: true,
  };
  type Phase = 'marked' | 'disputed' | 'withdrawn';
  const absent = (phase: Phase) => ({
    booking_id: BOOKING,
    status: phase === 'disputed' ? 'disputed' : 'no_show',
    arrival: null,
    late: null,
    no_show: {
      by: 'passenger',
      at: T('07:52'),
      contest_until: T('23:00'),
      status: phase === 'disputed' ? 'disputed' : 'pending',
    },
    rider: RIDER,
  });
  const lateSeat = (phase: Phase) => ({
    booking_id: BOOKING,
    status: 'completed',
    arrival: { at: T('08:21'), source: 'driver_tap' },
    late: {
      minutes: 8,
      mark: true,
      mark_status: phase === 'disputed' ? 'disputed' : 'pending',
      contest_until: T('23:00'),
    },
    no_show: null,
    rider: RIDER,
  });
  /** A server that moves marked -> disputed (open_contest) -> withdrawn (withdraw_contest), as the real one does. */
  const serveFrom = (
    first: Phase,
    seat: (phase: Phase) => unknown,
    own: { subject: string; opened_role: string; booking_id: string | null },
  ) => {
    let phase: Phase = first;
    mockRespond = (name) => {
      if (name === 'open_contest') {
        phase = 'disputed';
        return Promise.resolve(
          ok({ dispute_id: DISPUTE, booking_id: BOOKING, status: 'disputed' }),
        );
      }
      if (name === 'withdraw_contest') {
        phase = 'withdrawn';
        return Promise.resolve(
          ok({ dispute_id: DISPUTE, status: 'withdrawn', booking_status: 'no_show' }),
        );
      }
      return Promise.resolve(ok(wrapUp([seat(phase)])));
    };
    mockDisputes = () =>
      ok(
        phase === 'marked'
          ? []
          : [row({ ...own, status: phase === 'disputed' ? 'open' : 'withdrawn' })],
      );
  };

  it("a passenger's contest sent and taken back on this phone leaves the mark as the server has it, with no new link", async () => {
    serveFrom('marked', absent, {
      subject: 'passenger_no_show',
      opened_role: 'passenger',
      booking_id: BOOKING,
    });
    await renderHost('passenger');
    await fireEvent.press(await screen.findByRole('button', { name: "Something's wrong?" }));
    await fireEvent.press(await screen.findByRole('radio', { name: 'I was there' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Under review')).toBeOnTheScreen();
    await withdrawNow();
    expect(await screen.findByText('You were marked absent')).toBeOnTheScreen();
    expect(screen.queryByText('Under review')).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: "Something's wrong?" })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', WITHDRAW)).not.toBeOnTheScreen();
  });

  it("the driver's late-arrival contest sent and taken back reads as the plain mark, with no new link", async () => {
    serveFrom('marked', lateSeat, {
      subject: 'late_arrival',
      opened_role: 'driver',
      booking_id: null,
    });
    await renderHost('driver');
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Contest the mark, Jad Tannous' }),
    );
    await fireEvent.press(await screen.findByRole('radio', { name: 'Road closure' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(
      await screen.findByText('8 min after your promise: mark under review'),
    ).toBeOnTheScreen();
    await withdrawNow();
    expect(
      await screen.findByText('8 min after your promise: a late-arrival mark'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Contest the mark/ })).not.toBeOnTheScreen();
  });

  it('after a restart a withdrawn contest still hides the link: it is read from the disputes table', async () => {
    serveFrom('withdrawn', absent, {
      subject: 'passenger_no_show',
      opened_role: 'passenger',
      booking_id: BOOKING,
    });
    await renderHost('passenger');
    await screen.findByText('You were marked absent');
    await waitFor(() => expect(mockTableCalls.length).toBeGreaterThan(0));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: "Something's wrong?" })).not.toBeOnTheScreen(),
    );
  });

  it('keeps the link when the disputes cannot be read (the server still refuses a repeat)', async () => {
    mockRespond = () => Promise.resolve(ok(wrapUp([absent('marked')])));
    mockDisputes = () => raised('boom', 500);
    await renderHost('passenger');
    expect(await screen.findByRole('button', { name: "Something's wrong?" })).toBeOnTheScreen();
  });

  it("the driver's confirm button is named with its own visible words and the rider", async () => {
    serveFrom('disputed', lateSeat, {
      subject: 'late_arrival',
      opened_role: 'driver',
      booking_id: null,
    });
    await renderHost('driver');
    await fireEvent.press(await screen.findByRole('button', { name: /^Withdraw the contest/ }));
    expect(screen.getByRole('button', { name: 'Yes, withdraw it, Jad Tannous' })).toBeOnTheScreen();
  });

  it('reads the seat as the server has it when the withdrawal committed but its answer was lost', async () => {
    serveFrom('marked', absent, {
      subject: 'passenger_no_show',
      opened_role: 'passenger',
      booking_id: BOOKING,
    });
    const served = mockRespond;
    mockRespond = async (name, args) => {
      const answer = await served(name, args);
      return name === 'withdraw_contest' ? raised('boom', 500) : answer;
    };
    await renderHost('passenger');
    await fireEvent.press(await screen.findByRole('button', { name: "Something's wrong?" }));
    await fireEvent.press(await screen.findByRole('radio', { name: 'I was there' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Under review')).toBeOnTheScreen();
    await withdrawNow();
    expect(await screen.findByText('You were marked absent')).toBeOnTheScreen();
    expect(screen.queryByText('Under review')).not.toBeOnTheScreen();
    // The refusal went with the proof that the withdrawal had committed.
    await waitFor(() =>
      expect(screen.queryByTestId('wrapup.withdraw.refusal')).not.toBeOnTheScreen(),
    );
  });

  it('reads the seat as withdrawn when the result cannot be read again after the withdrawal', async () => {
    serveFrom('disputed', absent, {
      subject: 'passenger_no_show',
      opened_role: 'passenger',
      booking_id: BOOKING,
    });
    const served = mockRespond;
    mockRespond = async (name, args) => {
      const answer = await served(name, args);
      return name === 'get_trip_wrap_up' && mockRpcCalls.some((c) => c.name === 'withdraw_contest')
        ? raised('boom', 500)
        : answer;
    };
    await renderHost('passenger');
    await withdrawNow();
    expect(await screen.findByText('You were marked absent')).toBeOnTheScreen();
    expect(screen.queryByText('Under review')).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', WITHDRAW)).not.toBeOnTheScreen();
  });
});

describe('WrapUpHost: a contest decided meanwhile (03 §3.12, M41)', () => {
  // The trip's status changes as the route reads the trip again; the host stays mounted.
  let setStatus: (status: string) => void;
  function Page({ viewer }: { viewer: 'driver' | 'passenger' }) {
    const [status, set] = useState('arrived');
    useEffect(() => {
      setStatus = set;
    }, []);
    return (
      <WrapUpHost
        tripId={TRIP}
        status={status}
        viewer={viewer}
        direction="to_campus"
        campus="CST"
        closed={false}
        onDone={jest.fn()}
      />
    );
  }

  /** Contests from this phone, then the moderator decides and the wrap-up is read again. */
  async function decided(
    viewer: 'driver' | 'passenger',
    before: unknown,
    after: unknown,
    link: RegExp,
    reason: string,
    shown: string,
  ) {
    let seat = before;
    mockRespond = (name) =>
      Promise.resolve(
        ok(
          name === 'open_contest'
            ? { dispute_id: BOOKING, booking_id: BOOKING, status: 'disputed' }
            : wrapUp([seat]),
        ),
      );
    mockDisputes = () => ok([]);
    await renderWithI18n(<Page viewer={viewer} />);
    await fireEvent.press(await screen.findByRole('button', { name: link }));
    await fireEvent.press(await screen.findByRole('radio', { name: reason }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText(/under review/i);
    const reads = () => mockRpcCalls.filter(({ name }) => name === 'get_trip_wrap_up').length;
    const was = reads();
    seat = after;
    await act(() => setStatus('completed'));
    await waitFor(() => expect(reads()).toBeGreaterThan(was));
    expect(await screen.findByText(shown)).toBeOnTheScreen();
  }

  it('a decided no-show contest no longer reads "Under review"', async () => {
    const mark = { by: 'passenger', at: T('07:52'), contest_until: T('23:00'), status: 'pending' };
    await decided(
      'passenger',
      { ...UNDER_REVIEW, status: 'no_show', no_show: mark },
      { ...UNDER_REVIEW, status: 'no_show', no_show: { ...mark, status: 'confirmed' } },
      /Something's wrong/,
      'I was there',
      'You were marked absent',
    );
  });

  it('an upheld late-arrival mark no longer reads "under review" for the driver', async () => {
    const late = { minutes: 8, mark: true, mark_status: 'pending', contest_until: T('23:00') };
    const seat = {
      booking_id: BOOKING,
      status: 'completed',
      arrival: { at: T('08:21'), source: 'driver_tap' },
      late,
      no_show: null,
      rider: UNDER_REVIEW.rider,
    };
    await decided(
      'driver',
      seat,
      { ...seat, late: { ...late, mark_status: 'confirmed' } },
      /^Contest the mark/,
      'Road closure',
      '8 min after your promise: a late-arrival mark',
    );
  });
});
