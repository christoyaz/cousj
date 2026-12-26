// admin_search_users and admin_get_user answers (B41; 06 §9.5): the member search and the member detail of the
// console's Users pages. The console draws what is parsed here, so a malformed answer is null (a fault, never a
// half-drawn page). The keys are the server's own (snake_case); zod drops every key not named here, so a member role, a
// place or an id the page has no use for never reaches it. The e-mail is the admin read's only: a moderator's answer
// has no such key.
// Account state and staff roles stay text, so the page labels a value this build does not know generically.
import { z } from 'zod';
import { VEHICLE_COLOURS, VEHICLE_PLATE } from './vehicles.ts';

const count = z.number().int().nonnegative();
/** A Beirut date as the server writes it: "2026-12-17" (day) or "2026-09" (month). */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const month = z.string().regex(/^\d{4}-\d{2}$/);

const hit = z.object({
  user_id: z.uuid(),
  display_name: z.string(),
  account_status: z.string(),
  staff_roles: z.array(z.string()),
  member_since: month,
});

const search = z.object({ rows: z.array(hit), more_results: z.boolean() });
export type UserHit = z.infer<typeof hit>;
export type UserSearch = z.infer<typeof search>;

export function parseAdminUserSearch(answer: unknown): UserSearch | null {
  const parsed = search.safeParse(answer);
  return parsed.success ? parsed.data : null;
}

const at = z.iso.datetime({ offset: true });

// A report as a link: what the server sends to open /reports/:id, and no more (no note, no evidence, no people).
// The category and the status stay text, so the page labels a value this build does not know generically.
const reportLink = z.object({
  id: z.uuid(),
  category: z.string(),
  status: z.string(),
  created_at: at,
});
export type UserReportLink = z.infer<typeof reportLink>;

// One moderation_actions row against the member (06 §9.5). `reason` and `actor` are both null when the server withholds
// them (the caller's own page, or a decision that closed a report the caller is a party to), and `actor` is also null for
// a moderator whose profile is gone; the page tells the two apart by the reason. No user message, report ids, content
// reference or trip id ever arrives (zod drops them).
const sanction = z.object({
  id: z.uuid(),
  action: z.string(),
  suspend_days: z.number().int().nullable(),
  starts_at: at,
  ends_at: at.nullable(),
  created_at: at,
  lifts_action_id: z.uuid().nullable(),
  lifted: z.boolean(),
  actor: z.object({ user_id: z.uuid(), display_name: z.string() }).nullable(),
  reason: z.string().nullable(),
  reason_code: z.string().nullable().default(null),
});
export type UserSanction = z.infer<typeof sanction>;

const detail = z.object({
  user_id: z.uuid(),
  display_name: z.string(),
  faculty: z.string().nullable(),
  account_status: z.string(),
  suspended_until: z.iso.datetime({ offset: true }).nullable(),
  // The moderation action that stands against the member now (06 §10): the Decide panel's lift needs it. A missing key
  // reads as none.
  active_action_id: z.uuid().nullable().default(null),
  member_since: day,
  last_sign_in: day.nullable(),
  verified: z.boolean(),
  verified_on: day.nullable(),
  attestations: z.object({
    age_18_plus: day.nullable(),
    driving: day.nullable(),
    charter: z.object({ version: z.string(), on: day }).nullable(),
  }),
  // The counts, and the 20 newest report links each way (an older answer has none: no links).
  reports: z.object({
    received: count,
    filed: count,
    received_recent: z.array(reportLink).default([]),
    filed_recent: z.array(reportLink).default([]),
  }),
  // The 50 newest moderation rows, newest first (an older answer has none).
  sanctions: z.array(sanction).default([]),
  // late_arrivals: the confirmed late-arrival marks of the window (an older answer has none: zero).
  reliability: z.object({
    window_months: count,
    no_shows: count,
    late_cancellations: count,
    late_arrivals: count.default(0),
  }),
  // Null while features.ratings is off (an older answer has none).
  ratings: z
    .object({
      average: z.number().min(1).max(5).nullable(),
      count,
      tags: z.record(z.string(), count),
    })
    .nullable()
    .default(null),
  // Null while features.vehicles is off (an older answer has none). Staff read the whole plate (06 §9.5).
  vehicles: z
    .array(
      z.object({
        make: z.string(),
        model: z.string(),
        year: z.int(),
        colour: z.enum(VEHICLE_COLOURS),
        plate: z.string().regex(VEHICLE_PLATE),
        default: z.boolean(),
      }),
    )
    .nullable()
    .default(null),
  blocks: z.object({ system_cancellations: count }),
  staff_roles: z.array(z.string()),
  email: z.string().nullable().optional(),
});
export type UserDetail = z.infer<typeof detail>;

export function parseAdminUserDetail(answer: unknown): UserDetail | null {
  const parsed = detail.safeParse(answer);
  return parsed.success ? parsed.data : null;
}
