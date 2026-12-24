// The sanction calls' answers (B40; 06 §9.3, §10): admin_search_users, admin_get_user, admin_preview_sanction,
// admin_apply_sanction and admin_lift_sanction. The console shows only what is parsed here: a malformed answer is
// null (a fault, never a half-drawn page). The types are the answers' own keys (snake_case). zod drops every key not
// named here, so the e-mail an admin's member read carries never reaches the page (a member's staff roles are named
// below, for the member read only).
import { z } from 'zod';

const time = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();

const hit = z.object({
  user_id: z.uuid(),
  display_name: z.string(),
  account_status: z.string(),
});
const search = z.object({ rows: z.array(hit), more_results: z.boolean() });
export type SanctionHit = z.infer<typeof hit>;
export type SanctionSearch = z.infer<typeof search>;

// `active_action_id` is the moderation action that stands against the member now (the unlifted ban, else the running
// suspension that ends last); admin_get_user returns it to staff, and a missing key reads as none. `staff_roles` is
// required: the console hides warn and suspend on a staff member from a moderator (06 §5.3), so an answer without it
// is a fault, never "not staff". The roles are read only to decide that; the panel shows no role.
const member = hit.extend({
  suspended_until: time.nullable(),
  active_action_id: z.uuid().nullable().default(null),
  staff_roles: z.array(z.string()),
});
export type SanctionMember = z.infer<typeof member>;

const preview = z.object({
  trips_cancelled: count,
  bookings_cancelled: count,
  passengers_affected: count,
  series_affected: count,
  held_amount_returned_minor: count,
  /** The ladder's next step (06 §9.3): a hint, never a limit. */
  suggested: z.string(),
});
export type SanctionPreview = z.infer<typeof preview>;

const applied = z.object({
  action_id: z.uuid(),
  action: z.string(),
  ends_at: time.nullable(),
  status: z.string(),
  trips_cancelled: count,
  bookings_cancelled: count,
  reports_actioned: count,
});
export type SanctionApplied = z.infer<typeof applied>;

const lifted = z.object({
  action_id: z.uuid(),
  lifts_action_id: z.uuid(),
  status: z.string(),
  suspended_until: time.nullable(),
});
export type SanctionLifted = z.infer<typeof lifted>;

/** The ladder's steps, the radio list of the Decide controls (06 §9.3). */
export const SANCTION_ACTIONS = ['warn', 'suspend_7d', 'suspend_30d'] as const;
/** A step of the ladder, or `ban`: an admin's step with its own button and typed confirmation. */
export type SanctionAction = (typeof SANCTION_ACTIONS)[number] | 'ban';
/** The categories a suspended or banned member is shown (02 §6.7.3, S0-82); a warning has none. */
export const SANCTION_REASON_CODES = [
  'unsafe_driving',
  'harassment',
  'false_information',
  'repeated_no_shows',
  'other',
] as const;
export type SanctionReasonCode = (typeof SANCTION_REASON_CODES)[number];

function parser<T>(schema: z.ZodType<T>) {
  return (answer: unknown): T | null => {
    const parsed = schema.safeParse(answer);
    return parsed.success ? parsed.data : null;
  };
}

export const parseSanctionSearch = parser(search);
export const parseSanctionMember = parser(member);
export const parseSanctionPreview = parser(preview);
export const parseSanctionApplied = parser(applied);
export const parseSanctionLifted = parser(lifted);
