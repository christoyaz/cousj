// admin_list_disputes() and admin_get_dispute() answers (B42; 06 §9.4, §10). The console shows only what is
// parsed here: a malformed answer is null (a fault, never a half-drawn page). The types are the answers' own
// keys (snake_case), as the server names them. Subject, status, decision and the timeline's kinds stay text, so
// an enum value a later step adds (late_arrival, X6's payment) draws a generic label rather than failing the
// page. zod drops every key not named here: the evidence keeps only its three buckets, never a coordinate
// (02 DM-10, 06 §2), and no e-mail or member role is read.
import { z } from 'zod';

const time = z.iso.datetime({ offset: true });
const chip = z.object({ id: z.uuid(), display_name: z.string() }).nullable();
const bucket = z.union([z.string(), z.number()]);

const cursor = z.object({ opened_at: time, id: z.uuid() });
export type DisputeCursor = z.infer<typeof cursor>;

const listRow = z.object({
  id: z.uuid(),
  subject: z.string(),
  status: z.string(),
  decision: z.string().nullable(),
  opened_at: time,
  window_ends_at: time,
  overdue: z.boolean(),
  opened_role: z.string(),
  reason_code: z.string().nullable(),
  contester: chip,
  other_party: chip,
  trip_id: z.uuid(),
  trip_date: time,
});

const list = z.object({ rows: z.array(listRow), next_cursor: cursor.nullable() });

const history = z
  .object({
    opened: z.number(),
    received: z.number(),
    decided_for: z.number(),
    decided_against: z.number(),
  })
  .nullable();

const event = z.object({
  kind: z.string(),
  source: z.string(),
  at: time.nullable(),
  window_end_at: time.nullable().default(null),
  flags: z.array(z.string()).default([]),
  evidence: z
    .object({
      dist_bucket: bucket.optional(),
      acc_bucket: bucket.optional(),
      dwell_s: bucket.optional(),
    })
    .default({}),
});

const detail = z.object({
  id: z.uuid(),
  subject: z.string(),
  status: z.string(),
  decision: z.string().nullable(),
  opened_at: time,
  window_ends_at: time,
  opened_role: z.string(),
  reason_code: z.string().nullable(),
  note: z.string().nullable(),
  resolved_at: time.nullable(),
  resolved_by: chip,
  resolution_reason: z.string().nullable(),
  contester: chip,
  other_party: chip,
  contester_history: history,
  other_party_history: history,
  trip: z.object({
    id: z.uuid(),
    direction: z.string(),
    status: z.string(),
    departure_at: time,
    latest_arrival_at: time.nullable(),
    campus_code: z.string(),
  }),
  booking: z
    .object({
      id: z.uuid(),
      status: z.string(),
      window_start_at: time,
      window_end_at: time,
      confirmed_at: time.nullable(),
    })
    .nullable(),
  reliability_event: z
    .object({
      kind: z.string(),
      role: z.string(),
      status: z.string(),
      created_at: time,
      contest_until: time.nullable(),
    })
    .nullable(),
  // 06 §9.4 Decision: the booking's disputed no-show marks in event order; p_marks of a decision lists exactly these.
  // Only the mark's id and the trip role (driver or passenger): no member identity.
  pending_marks: z.array(
    z.object({ event_id: z.number().int(), role: z.enum(['driver', 'passenger']) }),
  ),
  at_pickup_before_absent: z.boolean().nullable(),
  timeline: z.array(event),
  related: z.array(
    z.object({
      id: z.uuid(),
      subject: z.string(),
      status: z.string(),
      decision: z.string().nullable(),
      opened_role: z.string(),
    }),
  ),
});

// admin_resolve_dispute()'s answer (06 §9.4 Decision): the contest as decided, the booking's end state and the marks
// as the server settled them.
const resolution = z.object({
  id: z.uuid(),
  status: z.literal('decided'),
  decision: z.string(),
  resolved_at: time,
  // Null for a trip-level late-arrival contest: it ends no booking (03 §3.12).
  booking_status: z.string().nullable(),
  marks: z.array(z.object({ event_id: z.number().int(), decision: z.string() })),
});

export type DisputeRow = z.infer<typeof listRow>;
export type DisputeMember = NonNullable<DisputeRow['contester']>;
export type DisputeDetail = z.infer<typeof detail>;
export type DisputeResolution = z.infer<typeof resolution>;
export type DisputePendingMark = DisputeDetail['pending_marks'][number];
export type DisputeTimelineEvent = DisputeDetail['timeline'][number];

export interface DisputePage {
  rows: DisputeRow[];
  /** The server's cursor, as one opaque string for the table; decodeDisputeCursor reads it back. */
  nextCursor: string | null;
}

/** The cursor the table keeps for a page: the server's `{opened_at, id}` as text. */
export function encodeDisputeCursor(value: DisputeCursor): string {
  return JSON.stringify({ opened_at: value.opened_at, id: value.id });
}

/** The server's cursor back from the table's text; null when the text is not one. */
export function decodeDisputeCursor(text: string): DisputeCursor | null {
  try {
    const parsed = cursor.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function parseDisputeList(answer: unknown): DisputePage | null {
  const parsed = list.safeParse(answer);
  if (!parsed.success) return null;
  const { rows, next_cursor: next } = parsed.data;
  return { rows, nextCursor: next === null ? null : encodeDisputeCursor(next) };
}

export function parseDisputeDetail(answer: unknown): DisputeDetail | null {
  const parsed = detail.safeParse(answer);
  return parsed.success ? parsed.data : null;
}

export function parseDisputeResolution(answer: unknown): DisputeResolution | null {
  const parsed = resolution.safeParse(answer);
  return parsed.success ? parsed.data : null;
}
