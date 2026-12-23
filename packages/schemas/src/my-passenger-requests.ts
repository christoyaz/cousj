// B32's passenger pin, the owner's side (03 §3.3 PR-1 and PR-3; 05 M13 Sent, M24): what `create_passenger_request`,
// `list_my_passenger_requests` and `cancel_passenger_request` answer, as 20261217016000_b32_create_pin.sql and
// 20261217017000_b32_pin_reads.sql build them. A card keeps only the keys the Sent card uses: the pin's own
// coordinates, which the server also sends the owner, are dropped here, as is any unknown key. A list of more
// A list with one pin twice, or any row that breaks a rule makes the whole answer null, so a screen
// never draws half an answer. A malformed answer is null.
import { z } from 'zod';

export const MY_PASSENGER_REQUEST_DIRECTIONS = ['to_campus', 'from_campus'] as const;
export const MY_PASSENGER_REQUEST_TIME_KINDS = ['arrive_by', 'depart_at'] as const;

/** One of my open request pins, as the Sent card shows it. */
export interface MyPassengerRequest {
  id: string;
  direction: (typeof MY_PASSENGER_REQUEST_DIRECTIONS)[number];
  /** Arrive by (to the campus) or leave at (from it). */
  timeKind: (typeof MY_PASSENGER_REQUEST_TIME_KINDS)[number];
  campus: { id: string; code: string; shortName: string };
  /** The area label I picked ("Jal el Dib"); the server requires one. */
  pinLabel: string;
  /** The Beirut day and time I asked for (`YYYY-MM-DD`, `HH:MM`). */
  localDate: string;
  localTime: string;
  neededAt: string;
  note: string | null;
  /** When the pin stops showing to drivers. */
  expiresAt: string;
  createdAt: string;
}

const text = z.string().min(1);
const instant = z.iso.datetime({ offset: true });

const card = z
  .object({
    id: z.uuid(),
    status: z.literal('open'),
    direction: z.enum(MY_PASSENGER_REQUEST_DIRECTIONS),
    time_kind: z.enum(MY_PASSENGER_REQUEST_TIME_KINDS),
    campus: z.object({ id: z.uuid(), code: text, short_name: text }),
    pin_label: text,
    local_date: z.iso.date(),
    local_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    needed_at: instant,
    note: z.string().nullable(),
    expires_at: instant,
    created_at: instant,
  })
  // The table's time_kind check: a ride to the campus has an arrival, a ride from it a departure.
  .refine((c) => (c.direction === 'to_campus') === (c.time_kind === 'arrive_by'));

// No cap here: `pin.max_open_per_passenger` is a staff setting with a minimum and no maximum (b11b), so a list
// longer than any number picked now is still a good answer; the server bounds it.
const cards = z
  .array(card)
  .refine((list) => new Set(list.map((c) => c.id.toLowerCase())).size === list.length);

/** list_my_passenger_requests's cards, the soonest first as the server sends them. Null when malformed. */
export function parseMyPassengerRequests(answer: unknown): MyPassengerRequest[] | null {
  const parsed = cards.safeParse(answer);
  if (!parsed.success) return null;
  return parsed.data.map((c) => ({
    id: c.id,
    direction: c.direction,
    timeKind: c.time_kind,
    campus: { id: c.campus.id, code: c.campus.code, shortName: c.campus.short_name },
    pinLabel: c.pin_label,
    localDate: c.local_date,
    localTime: c.local_time,
    neededAt: c.needed_at,
    note: c.note,
    expiresAt: c.expires_at,
    createdAt: c.created_at,
  }));
}

/** What a new pin answers. */
export interface PassengerRequestCreated {
  id: string;
  /** When the pin stops showing to drivers. */
  expiresAt: string;
}

const created = z.object({ passenger_request_id: z.uuid(), expires_at: instant });

/** create_passenger_request's answer. Null when malformed. */
export function parsePassengerRequestCreated(answer: unknown): PassengerRequestCreated | null {
  const parsed = created.safeParse(answer);
  if (!parsed.success) return null;
  return { id: parsed.data.passenger_request_id, expiresAt: parsed.data.expires_at };
}

const cancelled = z.object({ passenger_request_id: z.uuid(), status: z.literal('cancelled') });

/** cancel_passenger_request's answer: the id of the pin that was removed. Null when malformed. */
export function parsePassengerRequestCancelled(answer: unknown): { id: string } | null {
  const parsed = cancelled.safeParse(answer);
  if (!parsed.success) return null;
  return { id: parsed.data.passenger_request_id };
}
