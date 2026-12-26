// The rows of list_ride_requests as the Requests tab shows them (05 M13; B33 Z2): which box a row goes to,
// what a card is given, and what is left out. Fictitious personas only.
import type { RideRequestRow } from '@cousj/schemas';
import { toAnswerCount, toRequestsState } from '../requests-queries';

const TRIP = {
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  status: 'scheduled',
  direction: 'to_campus',
  campus: { id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a', code: 'CST', shortName: 'CST Mar Roukoz' },
  departureAt: '2026-12-18T05:20:00+00:00',
  latestArrivalAt: '2026-12-18T06:30:00+00:00',
  seatsLeft: 2,
  routeVersion: 1,
  editSeq: 0,
} as const satisfies RideRequestRow['trip'];

const MAYA = { id: 'a1', firstName: 'Maya', lastName: 'Khoury', verified: true } as const;

function row(over: Partial<RideRequestRow>): RideRequestRow {
  return {
    id: 'r1',
    kind: 'request',
    status: 'pending',
    role: 'driver',
    createdAt: '2026-12-17T03:00:00+00:00',
    expiresAt: '2026-12-18T03:00:00+00:00',
    decidedAt: null,
    closedReason: null,
    note: null,
    pickupLabel: 'Jal el Dib',
    otherMember: MAYA,
    trip: TRIP,
    ...over,
  };
}

describe('toRequestsState', () => {
  it('maps a request on my trip to a To answer card without an effect (its quote gives it), with the promise', () => {
    const state = toRequestsState({ toAnswer: [row({})], sent: [], history: [] });
    expect(state).toEqual({
      status: 'ready',
      toAnswer: [
        {
          kind: 'request',
          id: 'r1',
          otherMember: { name: 'Maya Khoury', verified: true },
          trip: {
            departureAt: TRIP.departureAt,
            campusCode: 'CST',
            campus: 'CST Mar Roukoz',
            direction: 'to_campus',
          },
          tripVersion: `${TRIP.routeVersion}:${TRIP.editSeq}:${TRIP.departureAt}`,
          promiseAt: TRIP.latestArrivalAt,
        },
      ],
      sent: [],
      history: [],
    });
  });

  it('keeps the counts the row carries for the other member (B76)', () => {
    const reliability = { lateCancellations: 1, noShows: 0, lateArrivals: 0 };
    const state = toRequestsState({
      toAnswer: [row({ otherMember: { ...MAYA, reliability } })],
      sent: [],
      history: [],
    });
    expect(state.toAnswer[0]?.otherMember).toEqual({
      name: 'Maya Khoury',
      verified: true,
      reliability,
    });
  });

  it('maps an invite to me as an invite, its pickup left to M29', () => {
    const state = toRequestsState({
      toAnswer: [row({ kind: 'invite', role: 'passenger' })],
      sent: [],
      history: [],
    });
    expect(state.status === 'ready' && state.toAnswer).toEqual([
      expect.objectContaining({ kind: 'invite', id: 'r1' }),
    ]);
  });

  it('maps an invite I sent to its own Sent card', () => {
    const state = toRequestsState({
      toAnswer: [],
      sent: [row({ id: 'r3', kind: 'invite', role: 'driver' })],
      history: [],
    });
    expect(state.status === 'ready' && state.sent).toEqual([
      expect.objectContaining({ kind: 'invite', id: 'r3' }),
    ]);
  });

  it('maps a request I sent to a Sent card', () => {
    const state = toRequestsState({
      toAnswer: [],
      sent: [row({ id: 'r2', role: 'passenger' })],
      history: [],
    });
    expect(state.status === 'ready' && state.sent).toEqual([
      {
        kind: 'request',
        id: 'r2',
        otherMember: { name: 'Maya Khoury', verified: true },
        trip: {
          departureAt: TRIP.departureAt,
          campusCode: 'CST',
          campus: 'CST Mar Roukoz',
          direction: 'to_campus',
        },
      },
    ]);
  });

  it('leaves out a row whose other member the server hides', () => {
    const state = toRequestsState({
      toAnswer: [row({ otherMember: null })],
      sent: [row({ id: 'r2', role: 'passenger', otherMember: null })],
      history: [
        row({
          id: 'r3',
          role: 'passenger',
          status: 'accepted',
          decidedAt: '2026-12-17T04:00:00+00:00',
          otherMember: null,
        }),
      ],
    });
    expect(state).toEqual({ status: 'ready', toAnswer: [], sent: [], history: [] });
  });

  it('gives History only the three outcomes the copy has words for, at the decision time', () => {
    const decidedAt = '2026-12-17T04:00:00+00:00';
    const closed = (over: Partial<RideRequestRow>) =>
      row({ role: 'passenger', status: 'accepted', decidedAt, ...over });
    const state = toRequestsState({
      toAnswer: [],
      sent: [],
      history: [
        closed({ id: 'h1' }),
        closed({ id: 'h2', status: 'expired', closedReason: 'expiry' }),
        closed({ id: 'h3', status: 'withdrawn', closedReason: 'sibling_accepted' }),
        // No words yet (decisions log, B33): declined, withdrawn by me, accepted by me, blocked.
        closed({ id: 'h4', status: 'declined' }),
        closed({ id: 'h5', status: 'withdrawn' }),
        closed({ id: 'h6', role: 'driver' }),
        closed({ id: 'h7', status: 'cancelled', closedReason: 'blocked' }),
        closed({ id: 'h8', kind: 'invite' }),
      ],
    });
    expect(state.status === 'ready' && state.history).toEqual([
      {
        id: 'h1',
        otherMember: { name: 'Maya Khoury', verified: true },
        outcome: 'acceptedByThem',
        at: decidedAt,
      },
      {
        id: 'h2',
        otherMember: { name: 'Maya Khoury', verified: true },
        outcome: 'expired',
        at: decidedAt,
      },
      {
        id: 'h3',
        otherMember: { name: 'Maya Khoury', verified: true },
        outcome: 'withdrawnAuto',
        at: decidedAt,
      },
    ]);
  });
});

describe('toAnswerCount (the Requests tab badge, 05 §3.3)', () => {
  it('counts the cards the To answer box shows, not the rows the server hides', () => {
    const hidden = row({ id: 'r2', otherMember: null });
    expect(toAnswerCount([row({}), row({ id: 'r3' }), hidden])).toBe(2);
    expect(toAnswerCount([])).toBe(0);
  });
});

it('lists my own open ride requests under Sent (S0-99)', () => {
  const state = toRequestsState({ toAnswer: [], sent: [], history: [] }, [
    {
      id: 'aaaaaaaa-0000-4000-8000-000000000001',
      direction: 'to_campus',
      timeKind: 'arrive_by',
      campus: { id: 'c', code: 'CST', shortName: 'CST Mar Roukoz' },
      pinLabel: 'Jal el Dib',
      localDate: '2026-12-18',
      localTime: '07:55',
      neededAt: '2026-12-18T05:55:00+00:00',
      note: null,
      expiresAt: '2026-12-18T05:40:00+00:00',
      createdAt: '2026-12-17T05:00:00+00:00',
    },
  ]);
  expect(state.sent).toEqual([
    {
      kind: 'rideRequest',
      id: 'aaaaaaaa-0000-4000-8000-000000000001',
      area: 'Jal el Dib',
      campus: 'CST Mar Roukoz',
      direction: 'to_campus',
      at: '2026-12-18T05:55:00+00:00',
    },
  ]);
});
