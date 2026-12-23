// A stand-in for the staff API behind the console's Overview and Contests pages (design 06 §9.2, §9.4): two open
// contests and the counts, with the server's rules in the places a spec checks. Fictitious data only (09 §4.6).
import type { Page } from '@playwright/test';
import { bootAnswer, ok, refuse, serveRpc, type Answer, type Call } from './rpc-stub';

export const LINA = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Lina Fares' };
export const MAYA = { id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', display_name: 'Maya Khoury' };
export const OMAR = { id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Omar Haddad' };
export const NO_SHOW = 'd4444444-4444-4444-8444-444444444444';
export const LATE = 'e5555555-5555-4555-8555-555555555555';
export const NOTE = 'I was at the gate before the driver left.';
export const CAMPUS = {
  id: 'f6666666-6666-4666-8666-666666666666',
  code: 'CST',
  short_name: 'CST',
};
const OTHER_CAMPUS = { id: 'f7777777-7777-4777-8777-777777777777', code: 'CIS', short_name: 'CIS' };
const AT = '2026-12-22T08:00:00+00:00';

interface Contest {
  id: string;
  subject: string;
  status: 'open' | 'decided';
  decision: string | null;
  reason: string | null;
}

export interface FakeContestsApi {
  calls: Call[];
  contest(id: string): Contest | undefined;
}

export async function fakeContestsApi(page: Page): Promise<FakeContestsApi> {
  const contests: Contest[] = [
    { id: NO_SHOW, subject: 'passenger_no_show', status: 'open', decision: null, reason: null },
    { id: LATE, subject: 'late_arrival', status: 'open', decision: null, reason: null },
  ];
  const find = (id: unknown) => contests.find((c) => c.id === id);
  const open = () => contests.filter((c) => c.status === 'open');

  const markRole = (c: Contest) => (c.subject === 'late_arrival' ? 'driver' : 'passenger');

  const row = (c: Contest) => ({
    id: c.id,
    subject: c.subject,
    status: c.status,
    decision: c.decision,
    opened_at: AT,
    window_ends_at: '2026-12-29T08:00:00+00:00',
    overdue: false,
    opened_role: c.subject === 'late_arrival' ? 'driver' : 'passenger',
    reason_code: c.subject === 'late_arrival' ? 'road_closure' : 'i_was_there',
    contester: MAYA,
    other_party: c.subject === 'late_arrival' ? null : OMAR,
    trip_id: 'a8888888-8888-4888-8888-888888888888',
    trip_date: '2026-12-21T06:30:00+00:00',
  });

  const detail = (c: Contest) => ({
    ...row(c),
    note: NOTE,
    resolved_at: c.status === 'decided' ? AT : null,
    resolved_by:
      c.status === 'decided' ? { id: LINA.user_id, display_name: LINA.display_name } : null,
    resolution_reason: c.reason,
    contester_history: { opened: 1, received: 0, decided_for: 0, decided_against: 0 },
    other_party_history:
      c.subject === 'late_arrival'
        ? null
        : { opened: 0, received: 1, decided_for: 0, decided_against: 0 },
    trip: {
      id: 'a8888888-8888-4888-8888-888888888888',
      direction: 'to_campus',
      status: 'completed',
      departure_at: '2026-12-21T06:30:00+00:00',
      latest_arrival_at: null,
      campus_code: CAMPUS.code,
    },
    booking:
      c.subject === 'late_arrival'
        ? null
        : {
            id: 'b9999999-9999-4999-8999-999999999999',
            status: c.status === 'open' ? 'disputed' : 'completed',
            window_start_at: '2026-12-21T06:25:00+00:00',
            window_end_at: '2026-12-21T06:40:00+00:00',
            confirmed_at: null,
          },
    reliability_event: null,
    pending_marks: c.status === 'open' ? [{ event_id: 7, role: markRole(c) }] : [],
    at_pickup_before_absent: false,
    timeline: [
      {
        kind: 'absent_marked',
        source: 'driver',
        at: '2026-12-21T06:41:00+00:00',
        evidence: { dist_bucket: 'le150', acc_bucket: 'le20', dwell_s: 240 },
        // A coordinate the server never sends: the console must not draw it (R-8).
        lat: 33.93421,
        lng: 35.59187,
      },
    ],
    related: [],
  });

  function answer(name: string, args: Record<string, unknown>): Answer {
    const boot = bootAnswer(name, { ...LINA, roles: ['moderator'] });
    if (boot !== undefined) return boot;
    switch (name) {
      case 'admin_list_disputes': {
        const filter = (args['p_filter'] ?? {}) as { status?: string | null; subject?: string };
        const rows = contests
          .filter((c) => !filter.status || c.status === filter.status)
          .filter((c) => !filter.subject || c.subject === filter.subject)
          .map(row);
        return ok({ rows, next_cursor: null });
      }
      case 'admin_get_dispute': {
        const contest = find(args['p_dispute_id']);
        return contest === undefined ? refuse('not_found', 404) : ok(detail(contest));
      }
      case 'admin_resolve_dispute': {
        const contest = find(args['p_dispute_id']);
        if (contest === undefined) return refuse('not_found', 404);
        if (contest.status !== 'open') return refuse('invalid_state', 409);
        // What the server requires of a decision: a request id, a reason, every pending mark, and a booking state
        // only where there is a booking.
        const marks = args['p_marks'] as { event_id: number; decision: string }[] | undefined;
        const late = contest.subject === 'late_arrival';
        const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
        if (
          !uuid.test(String(args['p_client_request_id'])) ||
          String(args['p_reason']).trim().length < 10 ||
          marks?.length !== 1 ||
          marks[0]?.event_id !== 7 ||
          late !== ((args['p_booking_status'] ?? null) === null)
        ) {
          return refuse('invalid_input', 400);
        }
        contest.status = 'decided';
        contest.decision = String(args['p_decision']);
        contest.reason = String(args['p_reason']);
        return ok({
          id: contest.id,
          status: 'decided',
          decision: contest.decision,
          resolved_at: AT,
          booking_status: args['p_booking_status'] ?? null,
          marks: args['p_marks'],
        });
      }
      case 'admin_overview': {
        const campus = args['p_campus_id'];
        const campuses = [
          { campus: CAMPUS, trips: 4, seats: 6, pins: 2 },
          { campus: OTHER_CAMPUS, trips: 0, seats: 0, pins: 0 },
        ]
          .filter((c) => campus === undefined || c.campus.id === campus)
          .map((c) => ({
            campus_id: c.campus.id,
            code: c.campus.code,
            short_name: c.campus.short_name,
            trips_next_7d: c.trips,
            booked_seats: c.seats,
            open_pins: c.pins,
          }));
        return ok({
          campus_id: campus ?? null,
          reports: {
            open_unassigned: 2,
            assigned_to_me: 0,
            escalated: 0,
            queue_total: 2,
            oldest_open_at: '2026-12-21T09:00:00+00:00',
            overdue: 1,
          },
          contests: { open: open().length, overdue: 0 },
          campuses,
        });
      }
      default:
        return refuse('not_found', 404);
    }
  }

  const calls = await serveRpc(page, answer);
  return { calls, contest: find };
}
