// admin_stats() answer (B95; 06 §9.14): the console's operational numbers for a period. Aggregates and campus labels
// only; a malformed answer is null (a fault, never a half-drawn page). The server hides small counts itself: a count
// is a number, "<5" (1 to 4) or "hidden" (kept back so that a total does not give a small one away). zod drops every key not named here.
import { z } from 'zod';

const count = z.number().int().min(0);
const cell = z.union([count, z.literal('<5'), z.literal('hidden')]);

// USJ's published Impact totals of this semester (B72), as the app reads them; null while pricing is off.
const impact = z.object({
  since: z.iso.date(),
  through: z.iso.date().nullable(),
  totals: z
    .object({
      rides: count,
      on_board_m: count,
      co2_g: count,
      litres_ml: count,
      money_minor: count.nullable(),
    })
    .nullable(),
});

const stats = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  campus_id: z.uuid().nullable(),
  members: z.object({
    total: count.nullable(),
    new: count.nullable(),
    active: cell,
    active_drivers: cell,
    by_role: z.object({ student: cell, teacher: cell, psg: cell, unset: cell }).nullable(),
  }),
  trips: z.object({
    published: cell,
    completed: cell,
    cancelled_by_driver: cell,
    cancelled_late: cell,
  }),
  seats: z.object({ offered: cell, booked: cell, fill_rate: count.nullable() }),
  requests: z.object({
    created: cell,
    accepted: cell,
    declined: cell,
    expired: cell,
    withdrawn: cell,
  }),
  reliability: z.object({ late_cancel: cell, no_show: cell, late_arrival: cell }),
  reports: z.object({
    opened: cell,
    closed: cell,
    median_first_action_h: z.number().min(0).nullable(),
  }),
  sanctions: z.object({ warn: cell, suspend: cell, ban: cell }),
  impact: impact.nullable(),
  by_campus: z.array(
    z.object({
      campus_id: z.uuid(),
      code: z.string(),
      short_name: z.string(),
      active: z.boolean(),
      active_members: cell,
      active_drivers: cell,
      published: cell,
      completed: cell,
      cancelled_by_driver: cell,
      cancelled_late: cell,
      seats_offered: cell,
      seats_booked: cell,
      requests_created: cell,
      reports_opened: cell,
    }),
  ),
});

export type AdminStats = z.infer<typeof stats>;
export type StatsCampus = AdminStats['by_campus'][number];
export type StatsCell = z.infer<typeof cell>;
export type StatsImpact = z.infer<typeof impact>;

export function parseAdminStats(answer: unknown): AdminStats | null {
  const parsed = stats.safeParse(answer);
  return parsed.success ? parsed.data : null;
}
