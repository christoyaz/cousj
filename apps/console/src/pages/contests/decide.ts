// What a moderator may decide on a contest and what each decision fixes (design 06 §9.4 Decision; 03 §3.12, BK-14).
// These are the rules admin_resolve_dispute checks again (migration 20261217230000): the decisions a subject allows,
// the booking states a decision may end in, and the marks each decision confirms or voids. The page builds its call
// from them; the server refuses anything that differs, so a mistake here is a refusal, never a wrong outcome.
import type { DisputeMarkDecision, DisputePendingMark } from '@cousj/api-client';

export type DecisionValue = 'uphold' | 'void' | 'passenger_absent' | 'driver_absent' | 'both_void';
export type BookingEnd = 'no_show' | 'driver_no_show' | 'completed' | 'cancelled_by_system';

// late_arrival is a trip-level contest on the driver's mark: uphold confirms it, void voids it (03 §3.12).
const MARK_SUBJECTS = new Set([
  'passenger_no_show',
  'driver_no_show',
  'interrupted_trip',
  'late_arrival',
]);

/**
 * The decisions the console offers for a subject. A payment contest is decided with the wallet (X6), and a subject
 * this build does not know is not decided blind: both offer nothing.
 */
export function decisionsFor(subject: string): readonly DecisionValue[] {
  if (subject === 'conflicting_no_show') return ['passenger_absent', 'driver_absent', 'both_void'];
  return MARK_SUBJECTS.has(subject) ? ['uphold', 'void'] : [];
}

/**
 * The states the booking may end in: one when the decision fixes it, two when the moderator chooses, none for a
 * late-arrival contest (it has no booking; the server refuses a state for it).
 */
export function bookingEndsFor(subject: string, decision: DecisionValue): readonly BookingEnd[] {
  if (subject === 'late_arrival') return [];
  if (decision === 'passenger_absent') return ['no_show'];
  if (decision === 'driver_absent') return ['driver_no_show'];
  if (decision === 'uphold' && subject === 'passenger_no_show') return ['no_show'];
  if (decision === 'uphold' && subject === 'driver_no_show') return ['driver_no_show'];
  return ['completed', 'cancelled_by_system'];
}

/** Every pending mark with what the decision does to it: uphold confirms, the claimed role's mark is confirmed. */
export function marksFor(
  decision: DecisionValue,
  pending: readonly DisputePendingMark[],
): DisputeMarkDecision[] {
  return pending.map((mark) => ({
    event_id: mark.event_id,
    decision:
      decision === 'uphold' ||
      (decision === 'passenger_absent' && mark.role === 'passenger') ||
      (decision === 'driver_absent' && mark.role === 'driver')
        ? 'confirm'
        : 'void',
  }));
}
