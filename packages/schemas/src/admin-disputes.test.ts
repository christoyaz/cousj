// admin_list_disputes() and admin_get_dispute() answers (B42; 06 §9.4, §10). The console shows what is parsed,
// so a malformed answer is null (a fault, never a half-drawn page), and the detail keeps only the three
// evidence buckets and no coordinate (02 DM-10, 06 §2), whatever the server sent.
import { describe, expect, it } from 'vitest';
import {
  decodeDisputeCursor,
  encodeDisputeCursor,
  parseDisputeDetail,
  parseDisputeList,
  parseDisputeResolution,
} from './admin-disputes.ts';

const ID = '00000000-0000-4000-8000-0000000000d1';
const USER_A = '00000000-0000-4000-8000-0000000000a1';
const USER_B = '00000000-0000-4000-8000-0000000000b1';
const AT = '2026-12-17T08:00:00+00:00';

const row = {
  id: ID,
  subject: 'passenger_no_show',
  status: 'open',
  decision: null,
  opened_at: AT,
  window_ends_at: '2026-12-18T08:00:00+00:00',
  overdue: false,
  opened_role: 'passenger',
  reason_code: 'i_was_there',
  contester: { id: USER_A, display_name: 'Maya Khoury' },
  other_party: { id: USER_B, display_name: 'Karim Haddad' },
  trip_id: '00000000-0000-4000-8000-0000000000c1',
  trip_date: '2026-12-17T06:30:00+00:00',
};

const detail = {
  ...row,
  decision_detail: {},
  note: 'I was at the gate.',
  resolved_at: null,
  resolved_by: null,
  resolution_reason: null,
  contester_history: { opened: 2, received: 0, decided_for: 1, decided_against: 0 },
  other_party_history: null,
  trip: {
    id: row.trip_id,
    direction: 'to_campus',
    status: 'completed',
    departure_at: row.trip_date,
    latest_arrival_at: null,
    campus_code: 'MSH',
  },
  booking: {
    id: '00000000-0000-4000-8000-0000000000e1',
    status: 'disputed',
    window_start_at: row.trip_date,
    window_end_at: '2026-12-17T06:40:00+00:00',
    confirmed_at: AT,
  },
  reliability_event: {
    kind: 'no_show',
    role: 'passenger',
    status: 'disputed',
    created_at: AT,
    contest_until: '2026-12-18T08:00:00+00:00',
  },
  pending_marks: [{ event_id: 41, role: 'passenger' }],
  at_pickup_before_absent: true,
  timeline: [
    { kind: 'accepted', source: 'system', at: AT },
    {
      kind: 'at_pickup',
      source: 'driver',
      at: AT,
      flags: ['far'],
      evidence: { dist_bucket: '<=150m', acc_bucket: 'low', dwell_s: 42, lat: 33.88, lng: 35.5 },
    },
  ],
  related: [
    {
      id: ID,
      subject: 'conflicting_no_show',
      status: 'open',
      decision: null,
      opened_role: 'driver',
    },
  ],
};

describe('parseDisputeList', () => {
  it('reads the rows and turns the next cursor into one opaque string', () => {
    const cursor = { opened_at: AT, id: ID };
    const page = parseDisputeList({ rows: [row], next_cursor: cursor });
    expect(page?.rows[0]).toMatchObject({
      id: ID,
      subject: 'passenger_no_show',
      overdue: false,
      contester: { id: USER_A, display_name: 'Maya Khoury' },
    });
    expect(page?.nextCursor).toBe(encodeDisputeCursor(cursor));
    expect(decodeDisputeCursor(page?.nextCursor ?? '')).toEqual(cursor);
  });

  it('has no next cursor on the last page and keeps a deleted member as null', () => {
    const page = parseDisputeList({ rows: [{ ...row, contester: null }], next_cursor: null });
    expect(page?.nextCursor).toBeNull();
    expect(page?.rows[0]?.contester).toBeNull();
  });

  it.each([
    ['rows missing', { next_cursor: null }],
    ['a row with a bad id', { rows: [{ ...row, id: 'x' }], next_cursor: null }],
    [
      'a time with no offset',
      { rows: [{ ...row, opened_at: '2026-12-17T08:00:00' }], next_cursor: null },
    ],
    ['a cursor of the wrong shape', { rows: [], next_cursor: { id: ID } }],
  ])('is null for %s', (_name, answer) => {
    expect(parseDisputeList(answer)).toBeNull();
  });
});

describe('decodeDisputeCursor', () => {
  it.each(['', 'not json', '{"id":"x"}', 'null'])('is null for %j', (text) => {
    expect(decodeDisputeCursor(text)).toBeNull();
  });
});

describe('parseDisputeDetail', () => {
  it('reads the contest, its mark, the timeline and the related contests', () => {
    const value = parseDisputeDetail(detail);
    expect(value).toMatchObject({
      id: ID,
      note: 'I was at the gate.',
      at_pickup_before_absent: true,
      contester_history: { opened: 2, decided_for: 1 },
      other_party_history: null,
      trip: { campus_code: 'MSH', direction: 'to_campus' },
      booking: { status: 'disputed' },
      reliability_event: { kind: 'no_show', role: 'passenger' },
      related: [{ id: ID, subject: 'conflicting_no_show', opened_role: 'driver' }],
    });
    expect(value?.timeline[0]).toMatchObject({ kind: 'accepted', flags: [], evidence: {} });
    expect(value?.timeline[1]).toMatchObject({
      kind: 'at_pickup',
      source: 'driver',
      flags: ['far'],
    });
  });

  it("reads the booking's pending marks as {event_id, role}, in the server's order", () => {
    const marks = [
      { event_id: 41, role: 'passenger' },
      { event_id: 42, role: 'driver' },
    ];
    expect(parseDisputeDetail({ ...detail, pending_marks: marks })?.pending_marks).toEqual(marks);
    expect(parseDisputeDetail({ ...detail, pending_marks: [] })?.pending_marks).toEqual([]);
  });

  it('keeps only event_id and role of a pending mark', () => {
    const value = parseDisputeDetail({
      ...detail,
      pending_marks: [{ event_id: 41, role: 'driver', user_id: USER_A }],
    });
    expect(value?.pending_marks).toEqual([{ event_id: 41, role: 'driver' }]);
  });

  it.each([
    ['no pending_marks key', { ...detail, pending_marks: undefined }],
    [
      'a mark with a role that is not a trip role',
      { ...detail, pending_marks: [{ event_id: 41, role: 'moderator' }] },
    ],
    ['pending marks that are not a list', { ...detail, pending_marks: {} }],
    ['a mark with no event id', { ...detail, pending_marks: [{ role: 'driver' }] }],
    [
      'a mark whose event id is text',
      { ...detail, pending_marks: [{ event_id: '41', role: 'driver' }] },
    ],
  ])('is null for %s', (_name, answer) => {
    expect(parseDisputeDetail(answer)).toBeNull();
  });

  it('keeps the three evidence buckets and drops every other key, a coordinate included', () => {
    const value = parseDisputeDetail(detail);
    expect(value?.timeline[1]?.evidence).toEqual({
      dist_bucket: '<=150m',
      acc_bucket: 'low',
      dwell_s: 42,
    });
    expect(JSON.stringify(value)).not.toMatch(/33\.88|35\.5|"lat"|"lng"/);
  });

  it('reads a decided contest with no booking, mark or contester', () => {
    const value = parseDisputeDetail({
      ...detail,
      status: 'decided',
      decision: 'void',
      resolved_at: AT,
      resolved_by: { id: USER_B, display_name: 'Lina Fakhoury' },
      resolution_reason: 'The driver left early.',
      contester: null,
      booking: null,
      reliability_event: null,
      at_pickup_before_absent: null,
    });
    expect(value).toMatchObject({
      decision: 'void',
      resolved_by: { display_name: 'Lina Fakhoury' },
    });
    expect(value).toMatchObject({ contester: null, booking: null, reliability_event: null });
  });

  it.each([
    ['a timeline that is not a list', { ...detail, timeline: {} }],
    ['an event without a source', { ...detail, timeline: [{ kind: 'accepted', at: AT }] }],
    ['nothing', null],
  ])('is null for %s', (_name, answer) => {
    expect(parseDisputeDetail(answer)).toBeNull();
  });
});

describe('parseDisputeResolution', () => {
  const answer = {
    id: ID,
    status: 'decided',
    decision: 'void',
    resolved_at: AT,
    booking_status: 'completed',
    marks: [{ event_id: 41, decision: 'void' }],
  };

  it("reads the server's answer to a decision", () => {
    expect(parseDisputeResolution(answer)).toEqual(answer);
  });

  it('reads the answer to a trip-level late contest, which ends no booking (booking_status null)', () => {
    const late = { ...answer, decision: 'uphold', booking_status: null };
    expect(parseDisputeResolution(late)).toEqual(late);
  });

  it.each([
    ['a status that is not decided', { ...answer, status: 'open' }],
    ['no decision', { ...answer, decision: null }],
    ['marks that are not a list', { ...answer, marks: 'x' }],
    ['nothing', null],
  ])('is null for %s', (_name, value) => {
    expect(parseDisputeResolution(value)).toBeNull();
  });
});
