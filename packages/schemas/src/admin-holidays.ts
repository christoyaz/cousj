// The calendar calls' answers (C08; 06 §9.8): admin_list_holidays() (the rows) and admin_upsert_holiday (the saved or,
// for a dry run, the would-be row with the counts of the day). A malformed answer is null (a fault, never a half-drawn
// page). A row's kind stays text, so the page labels a kind this build does not know generically.
import { z } from 'zod';

const instant = z.iso.datetime({ offset: true });

const holiday = z.object({
  id: z.uuid(),
  local_date: z.iso.date(),
  campus_id: z.uuid().nullable(),
  campus_code: z.string().nullable(),
  campus_short_name: z.string().nullable(),
  name: z.string(),
  kind: z.string(),
  confirmed: z.boolean(),
  source_url: z.string().nullable(),
  note: z.string().nullable(),
  updated_at: instant,
});

// A dry run of a new row has no id and no updated_at yet.
const saved = holiday.extend({
  id: z.uuid().nullable(),
  updated_at: instant.nullable(),
  existing_occurrences: z.number().int().nonnegative(),
  booked_passengers: z.number().int().nonnegative(),
});

export type HolidayRow = z.infer<typeof holiday>;
export type HolidaySaved = z.infer<typeof saved>;

export function parseAdminHolidays(answer: unknown): HolidayRow[] | null {
  const parsed = z.array(holiday).safeParse(answer);
  return parsed.success ? parsed.data : null;
}

export function parseHolidaySaved(answer: unknown): HolidaySaved | null {
  const parsed = saved.safeParse(answer);
  return parsed.success ? parsed.data : null;
}
