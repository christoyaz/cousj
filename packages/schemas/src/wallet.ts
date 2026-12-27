// The three reads of the test wallet (20261225360800_b83_wallet_reads.sql; 03 §4.11; 05 M51, M54, M55). Pretend
// money in minor units. An answer that does not say it is test money is refused.
import { z } from 'zod';

export interface WalletSummary {
  /** features.wallet is on and the member is a demo member: there is a wallet to show. */
  eligible: boolean;
  /** Paid rides are on; off, rides are free. */
  paidRides: boolean;
  availableMinor: number;
  heldMinor: number;
}

export interface WalletHold {
  bookingId: string;
  tripId: string;
  departureAt: string;
  direction: 'to_campus' | 'from_campus';
  campusCode: string;
  /** null when the server does not name the driver to this member. */
  driverName: string | null;
  amountMinor: number;
  disputed: boolean;
}

export interface WalletEntry {
  id: number;
  at: string;
  /** The journal's kind; one the app does not know reads as "Wallet change". */
  kind: string;
  /** Signed: money in is positive. */
  amountMinor: number;
  tripId: string | null;
}

export interface WalletHistory {
  items: WalletEntry[];
  nextCursor: number | null;
}

const minor = z.number().int();
const at = z.iso.datetime({ offset: true });
const cursor = z.number().int().positive();

const summary = z.object({
  eligible: z.boolean(),
  paid_rides: z.boolean(),
  available_minor: minor,
  held_minor: minor.nonnegative(),
  currency: z.literal('USD'),
  test_mode: z.literal(true),
});

const holds = z.array(
  z.object({
    booking_id: z.uuid(),
    trip_id: z.uuid(),
    departure_at: at,
    direction: z.enum(['to_campus', 'from_campus']),
    campus_code: z.string().min(1),
    driver_name: z.string().nullable(),
    amount_minor: minor.positive(),
    state: z.enum(['held', 'disputed']),
  }),
);

const history = z.object({
  items: z.array(
    z.object({
      id: cursor,
      at,
      kind: z.string(),
      amount_minor: minor,
      trip_id: z.uuid().nullable(),
    }),
  ),
  next_cursor: cursor.nullable(),
});

export function parseWalletSummary(data: unknown): WalletSummary | null {
  const parsed = summary.safeParse(data);
  if (!parsed.success) return null;
  const row = parsed.data;
  return {
    eligible: row.eligible,
    paidRides: row.paid_rides,
    availableMinor: row.available_minor,
    heldMinor: row.held_minor,
  };
}

export function parseWalletHolds(data: unknown): WalletHold[] | null {
  const parsed = holds.safeParse(data);
  if (!parsed.success) return null;
  return parsed.data.map((row) => ({
    bookingId: row.booking_id,
    tripId: row.trip_id,
    departureAt: row.departure_at,
    direction: row.direction,
    campusCode: row.campus_code,
    driverName: row.driver_name,
    amountMinor: row.amount_minor,
    disputed: row.state === 'disputed',
  }));
}

export function parseWalletHistory(data: unknown): WalletHistory | null {
  const parsed = history.safeParse(data);
  if (!parsed.success) return null;
  return {
    items: parsed.data.items.map((row) => ({
      id: row.id,
      at: row.at,
      kind: row.kind,
      amountMinor: row.amount_minor,
      tripId: row.trip_id,
    })),
    nextCursor: parsed.data.next_cursor,
  };
}
