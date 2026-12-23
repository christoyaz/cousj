// The driver's "Interrupt trip" (03 TR-7, §4.7 interrupt_trip; 05 M36; B38 leftovers): the four reasons the server
// takes and what each does to the seats on board, as the sheet words it. `other` cancels them (full refund once the
// wallet is on) and counts as a late cancellation of the driver; breakdown, accident and emergency send them to a
// moderator, who decides, and add no mark by themselves. For accident and emergency the design also opens the
// Urgence screen (M50, X5): that link comes with `features.urgence`, which is off.
import { INTERRUPT_REASONS, type InterruptReason } from '@cousj/schemas';
import { tk } from '@cousj/i18n';

export { INTERRUPT_REASONS, type InterruptReason };

/** 03 TR-7's limit for the note. */
export const INTERRUPT_NOTE_MAX = 500;

export const INTERRUPT_REASON_KEYS = {
  breakdown: tk('tripday.interrupt.reason.breakdown'),
  accident: tk('tripday.interrupt.reason.accident'),
  emergency: tk('tripday.interrupt.reason.emergency'),
  other: tk('tripday.interrupt.reason.other'),
} as const satisfies Record<InterruptReason, string>;

const CANCELS = tk('tripday.interrupt.consequence.cancel');
const REVIEW = tk('tripday.interrupt.consequence.review');

/** The line under the reasons: what the chosen one does to the passengers on board. */
export function interruptConsequence(reason: InterruptReason | null): string | null {
  if (reason === null) return null;
  return reason === 'other' ? CANCELS : REVIEW;
}
