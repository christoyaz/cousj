// The console's two report reads (B40; 06 §9.3, §10): admin_list_reports (the queue's page) and admin_get_report
// (one report with its evidence snapshot), as 20261217225000_b40_report_reads.sql builds them. The console only
// reads. A parsed value keeps just the keys the pages show: a key the server adds later (an e-mail, a
// coordinate, the photo path) never reaches a page. The evidence snapshot is member-written text: it is parsed
// as schema 1 and a snapshot that is not is `null`, so the report still shows. A malformed answer is null.
import { z } from 'zod';

export const REPORT_STATUSES = ['open', 'in_review', 'escalated', 'actioned', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_CATEGORIES = [
  'harassment',
  'inappropriate_message',
  'unsafe_driving',
  'asked_for_cash_or_fare',
  'fake_identity',
  'discrimination',
  'spam',
  'low_rating_followup',
  'payment',
  'charter',
  'other',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_SOURCES = ['profile', 'chat', 'trip', 'rating', 'urgence'] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];

export const REPORT_ESCALATED_FILTERS = ['yes', 'no', 'any'] as const;
export const REPORT_ASSIGNED_FILTERS = ['me', 'unassigned', 'any'] as const;

const at = z.iso.datetime({ offset: true });
const person = z
  .object({ user_id: z.uuid(), display_name: z.string() })
  .nullable()
  .transform((value) =>
    value === null ? null : { id: value.user_id, displayName: value.display_name },
  );

/** A member as a chip shows them: the id and the full name. Null for a pseudonymised or missing account. */
export type ReportPerson = { id: string; displayName: string } | null;

const head = {
  id: z.uuid(),
  target_kind: z.enum(['member', 'trip', 'message', 'rating']),
  category: z.enum(REPORT_CATEGORIES),
  source: z.enum(REPORT_SOURCES),
  status: z.enum(REPORT_STATUSES),
  escalated: z.boolean(),
  created_at: at,
  target: person,
  reporter: person,
  assigned_to: person,
  // 08 §9.4: a report the system filed itself has no reporter. Absent from a server that predates the mark.
  automatic: z.boolean().default(false),
};

export interface ReportRow {
  id: string;
  targetKind: 'member' | 'trip' | 'message' | 'rating';
  category: ReportCategory;
  source: ReportSource;
  status: ReportStatus;
  escalated: boolean;
  createdAt: string;
  target: ReportPerson;
  reporter: ReportPerson;
  /** Filed by the system, not by a member: the console says so in the reporter's place. */
  automatic: boolean;
  assignedTo: ReportPerson;
}

function headOf(value: z.infer<z.ZodObject<typeof head>>): ReportRow {
  return {
    id: value.id,
    targetKind: value.target_kind,
    category: value.category,
    source: value.source,
    status: value.status,
    escalated: value.escalated,
    createdAt: value.created_at,
    target: value.target,
    reporter: value.reporter,
    automatic: value.automatic,
    assignedTo: value.assigned_to,
  };
}

const listRow = z
  .object({ ...head, open_on_target: z.number().int().nonnegative() })
  .transform((value) => ({ ...headOf(value), openOnTarget: value.open_on_target }));
const list = z.object({ rows: z.array(listRow), next_cursor: z.string().nullable() });

export interface ReportListRow extends ReportRow {
  /** Open reports on the same target, a party to them left out (the server counts). */
  openOnTarget: number;
}

export interface ReportList {
  rows: ReportListRow[];
  nextCursor: string | null;
}

export function parseReportList(answer: unknown): ReportList | null {
  const parsed = list.safeParse(answer);
  return parsed.success ? { rows: parsed.data.rows, nextCursor: parsed.data.next_cursor } : null;
}

// Evidence snapshot v1 (06 §9.3). Only text the console shows: stop labels (never a coordinate, R-8), of the
// photo only whether one was kept (its link comes from get-media-url, B59), no rating (X4). Unknown keys are dropped.
const evidence = z.object({
  schema: z.literal(1),
  captured_at: at,
  target: z.object({ display_name: z.string(), faculty: z.string().nullable() }).nullable(),
  trip: z
    .object({
      direction: z.enum(['to_campus', 'from_campus']),
      departure_at: at,
      status: z.string(),
      notes: z.string().nullable(),
      stops: z.array(z.object({ seq: z.number().int(), label: z.string() })),
    })
    .nullable(),
  messages: z.array(
    z.object({
      // A bigint in the table, so a JSON number in the snapshot; kept as text, only ever a list key.
      id: z.union([z.number().int(), z.string()]).transform(String),
      sender: z.enum(['target', 'reporter', 'other']),
      sent_at: at,
      body: z.string(),
    }),
  ),
  request_note: z.string().nullable(),
  photo_path: z.string().nullish(),
});

export interface ReportEvidence {
  capturedAt: string;
  target: { displayName: string; faculty: string | null } | null;
  trip: {
    direction: 'to_campus' | 'from_campus';
    departureAt: string;
    status: string;
    notes: string | null;
    stops: { seq: number; label: string }[];
  } | null;
  messages: { id: string; sender: 'target' | 'reporter' | 'other'; sentAt: string; body: string }[];
  requestNote: string | null;
  /** Whether the report kept the member's photo. */
  hasPhoto: boolean;
}

function readEvidence(value: unknown): ReportEvidence | null {
  const parsed = evidence.safeParse(value);
  if (!parsed.success) return null;
  const { captured_at, target, trip, messages, request_note, photo_path } = parsed.data;
  return {
    capturedAt: captured_at,
    target: target === null ? null : { displayName: target.display_name, faculty: target.faculty },
    trip:
      trip === null
        ? null
        : {
            direction: trip.direction,
            departureAt: trip.departure_at,
            status: trip.status,
            notes: trip.notes,
            stops: trip.stops,
          },
    messages: messages.map((m) => ({
      id: m.id,
      sender: m.sender,
      sentAt: m.sent_at,
      body: m.body,
    })),
    requestNote: request_note,
    hasPhoto: typeof photo_path === 'string',
  };
}

const detail = z.object({
  ...head,
  note: z.string().nullable(),
  resolution_reason: z.string().nullable(),
  updated_at: at,
  closed_at: at.nullable(),
  has_conversation: z.boolean(),
  trip_id: z.uuid().nullable().optional(),
  evidence: z.unknown(),
  // Only on a report with no target (the account is gone): whether an identity code waits for the decision, and
  // whether a ban decided on this report stands.
  departed: z.object({ code_waiting: z.boolean(), ban_in_force: z.boolean() }).optional(),
  target_history: z.object({
    account_status: z.string().nullable(),
    reports_received_12m: z.number().int().nonnegative(),
    blocking_cancellations: z.number().int().nonnegative(),
    sanctions: z.array(
      z.object({
        action: z.enum(['warn', 'suspend', 'ban']),
        suspend_days: z.number().int().nullable(),
        starts_at: at,
        ends_at: at.nullable(),
        lifted: z.boolean(),
      }),
    ),
  }),
  related: z.array(
    z.object({
      id: z.uuid(),
      category: z.enum(REPORT_CATEGORIES),
      status: z.enum(REPORT_STATUSES),
      created_at: at,
    }),
  ),
});

export interface ReportDetail extends ReportRow {
  note: string | null;
  resolutionReason: string | null;
  updatedAt: string;
  closedAt: string | null;
  hasConversation: boolean;
  /** The trip the report names, if any. */
  tripId: string | null;
  /** The snapshot as filed, or null when it is not schema 1. */
  evidence: ReportEvidence | null;
  /** For a member whose account is gone (B43); null for a member who is here. */
  departed: { codeWaiting: boolean; banInForce: boolean } | null;
  targetHistory: {
    accountStatus: string | null;
    reportsReceived12m: number;
    blockingCancellations: number;
    sanctions: {
      action: 'warn' | 'suspend' | 'ban';
      suspendDays: number | null;
      startsAt: string;
      endsAt: string | null;
      lifted: boolean;
    }[];
  };
  related: { id: string; category: ReportCategory; status: ReportStatus; createdAt: string }[];
}

export function parseReportDetail(answer: unknown): ReportDetail | null {
  const parsed = detail.safeParse(answer);
  if (!parsed.success) return null;
  const v = parsed.data;
  return {
    ...headOf(v),
    note: v.note,
    resolutionReason: v.resolution_reason,
    updatedAt: v.updated_at,
    closedAt: v.closed_at,
    hasConversation: v.has_conversation,
    tripId: v.trip_id ?? null,
    evidence: readEvidence(v.evidence),
    departed:
      v.departed === undefined
        ? null
        : { codeWaiting: v.departed.code_waiting, banInForce: v.departed.ban_in_force },
    targetHistory: {
      accountStatus: v.target_history.account_status,
      reportsReceived12m: v.target_history.reports_received_12m,
      blockingCancellations: v.target_history.blocking_cancellations,
      sanctions: v.target_history.sanctions.map((s) => ({
        action: s.action,
        suspendDays: s.suspend_days,
        startsAt: s.starts_at,
        endsAt: s.ends_at,
        lifted: s.lifted,
      })),
    },
    related: v.related.map((r) => ({
      id: r.id,
      category: r.category,
      status: r.status,
      createdAt: r.created_at,
    })),
  };
}

const action = z.object({
  id: z.uuid(),
  status: z.enum(REPORT_STATUSES),
  escalated: z.boolean(),
  closed_at: at.nullable(),
  updated_at: at,
  assigned_to: person,
});

/** What the four report actions answer (take, release, dismiss, escalate, reopen): the report as it now stands. */
export interface ReportAction {
  id: string;
  status: ReportStatus;
  escalated: boolean;
  closedAt: string | null;
  updatedAt: string;
  assignedTo: ReportPerson;
}

export function parseReportAction(answer: unknown): ReportAction | null {
  const parsed = action.safeParse(answer);
  if (!parsed.success) return null;
  const v = parsed.data;
  return {
    id: v.id,
    status: v.status,
    escalated: v.escalated,
    closedAt: v.closed_at,
    updatedAt: v.updated_at,
    assignedTo: v.assigned_to,
  };
}

// "View full conversation" (06 §9.3): the newest messages of the report's own thread, removed ones kept and marked.
const conversation = z.object({
  messages: z.array(
    z.object({
      // A bigint in the table: a JSON number here, kept as text.
      id: z.number().int().transform(String),
      sender: z.enum(['target', 'reporter', 'other', 'system']),
      body: z.string(),
      quick_reply_code: z.string().nullable(),
      sent_at: at,
      removed: z.boolean(),
    }),
  ),
  truncated: z.boolean(),
});

export interface ConversationMessage {
  id: string;
  sender: 'target' | 'reporter' | 'other' | 'system';
  body: string;
  /** The code of a quick reply; null for typed text and system lines. */
  quickReply: string | null;
  sentAt: string;
  removed: boolean;
}

export interface ReportConversation {
  messages: ConversationMessage[];
  /** The thread holds more messages than the server sends. */
  truncated: boolean;
}

export function parseReportConversation(answer: unknown): ReportConversation | null {
  const parsed = conversation.safeParse(answer);
  if (!parsed.success) return null;
  return {
    messages: parsed.data.messages.map((m) => ({
      id: m.id,
      sender: m.sender,
      body: m.body,
      quickReply: m.quick_reply_code,
      sentAt: m.sent_at,
      removed: m.removed,
    })),
    truncated: parsed.data.truncated,
  };
}

const removedMessage = z.object({ action_id: z.uuid(), message_id: z.number().int() });

export interface RemovedMessage {
  actionId: string;
  messageId: string;
}

export function parseRemovedMessage(answer: unknown): RemovedMessage | null {
  const parsed = removedMessage.safeParse(answer);
  return parsed.success
    ? { actionId: parsed.data.action_id, messageId: String(parsed.data.message_id) }
    : null;
}

// get-media-url's answer (B59); the console keeps the link only.
const photoLink = z.object({ url: z.url({ protocol: /^https?$/ }) });

export function parsePhotoLink(answer: unknown): { url: string } | null {
  const parsed = photoLink.safeParse(answer);
  return parsed.success ? parsed.data : null;
}

const removedContent = z.object({ action_id: z.uuid() });

export function parseRemovedContent(answer: unknown): { actionId: string } | null {
  const parsed = removedContent.safeParse(answer);
  return parsed.success ? { actionId: parsed.data.action_id } : null;
}

const securityCancel = z.object({
  action_id: z.uuid(),
  trips_cancelled: z.number().int().nonnegative(),
  bookings_cancelled: z.number().int().nonnegative(),
  requests_cancelled: z.number().int().nonnegative(),
});

/** What admin_security_cancel answers: how much it cancelled. */
export interface SecurityCancel {
  actionId: string;
  tripsCancelled: number;
  bookingsCancelled: number;
  requestsCancelled: number;
}

export function parseSecurityCancel(answer: unknown): SecurityCancel | null {
  const parsed = securityCancel.safeParse(answer);
  if (!parsed.success) return null;
  const v = parsed.data;
  return {
    actionId: v.action_id,
    tripsCancelled: v.trips_cancelled,
    bookingsCancelled: v.bookings_cancelled,
    requestsCancelled: v.requests_cancelled,
  };
}

const departedSanction = z.object({
  report_id: z.uuid(),
  action: z.enum(['warn', 'suspend_7d', 'suspend_30d', 'ban']),
  ends_at: at.nullable(),
});

/** What admin_sanction_departed answers: the decision on a report about a member whose account is gone. */
export function parseDepartedSanction(answer: unknown) {
  const parsed = departedSanction.safeParse(answer);
  if (!parsed.success) return null;
  const v = parsed.data;
  return { reportId: v.report_id, action: v.action, endsAt: v.ends_at };
}

const departedLift = z.object({ report_id: z.uuid(), still_banned: z.boolean() });

/** What admin_lift_departed_ban answers; `stillBanned` when another decision or an older ban still holds. */
export function parseDepartedLift(answer: unknown) {
  const parsed = departedLift.safeParse(answer);
  if (!parsed.success) return null;
  return { reportId: parsed.data.report_id, stillBanned: parsed.data.still_banned };
}
