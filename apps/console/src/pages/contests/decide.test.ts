// What a moderator may decide on a contest and what each decision fixes (design 06 §9.4 Decision; 03 §3.12,
// BK-14; the rules of admin_resolve_dispute, migration 20261217230000). The page builds p_marks and the booking's
// end state from these, so each case below is a case the server accepts or refuses.
import type { DisputePendingMark } from '@cousj/api-client';
import { describe, expect, it } from 'vitest';
import { bookingEndsFor, decisionsFor, marksFor } from './decide';

describe('decisionsFor', () => {
  it('offers the three claims for conflicting no-show claims', () => {
    expect(decisionsFor('conflicting_no_show')).toEqual([
      'passenger_absent',
      'driver_absent',
      'both_void',
    ]);
  });

  it.each(['passenger_no_show', 'driver_no_show', 'interrupted_trip', 'late_arrival'])(
    'offers uphold and void for %s',
    (subject) => {
      expect(decisionsFor(subject)).toEqual(['uphold', 'void']);
    },
  );

  it('offers nothing for a payment contest (decided with the wallet, X6) or a subject it does not know', () => {
    expect(decisionsFor('payment')).toEqual([]);
    expect(decisionsFor('something_new')).toEqual([]);
  });
});

describe('bookingEndsFor', () => {
  it.each([
    ['conflicting_no_show', 'passenger_absent', ['no_show']],
    ['conflicting_no_show', 'driver_absent', ['driver_no_show']],
    ['passenger_no_show', 'uphold', ['no_show']],
    ['driver_no_show', 'uphold', ['driver_no_show']],
    ['passenger_no_show', 'void', ['completed', 'cancelled_by_system']],
    ['driver_no_show', 'void', ['completed', 'cancelled_by_system']],
    ['conflicting_no_show', 'both_void', ['completed', 'cancelled_by_system']],
    ['interrupted_trip', 'uphold', ['completed', 'cancelled_by_system']],
    // a trip-level late contest has no booking to end (admin_resolve_dispute refuses a state for it)
    ['late_arrival', 'uphold', []],
    ['late_arrival', 'void', []],
  ] as const)('%s decided %s ends the booking as %j', (subject, decision, ends) => {
    expect(bookingEndsFor(subject, decision)).toEqual(ends);
  });
});

describe('marksFor', () => {
  const both: DisputePendingMark[] = [
    { event_id: 41, role: 'passenger' },
    { event_id: 42, role: 'driver' },
  ];

  it('confirms every pending mark on uphold and voids every one on void and both_void', () => {
    expect(marksFor('uphold', both)).toEqual([
      { event_id: 41, decision: 'confirm' },
      { event_id: 42, decision: 'confirm' },
    ]);
    expect(marksFor('void', both)).toEqual([
      { event_id: 41, decision: 'void' },
      { event_id: 42, decision: 'void' },
    ]);
    expect(marksFor('both_void', both)).toEqual([
      { event_id: 41, decision: 'void' },
      { event_id: 42, decision: 'void' },
    ]);
  });

  it("confirms the claimed role's mark and voids the other on passenger_absent and driver_absent", () => {
    expect(marksFor('passenger_absent', both)).toEqual([
      { event_id: 41, decision: 'confirm' },
      { event_id: 42, decision: 'void' },
    ]);
    expect(marksFor('driver_absent', both)).toEqual([
      { event_id: 41, decision: 'void' },
      { event_id: 42, decision: 'confirm' },
    ]);
  });

  it('lists nothing when no mark is pending, and keeps the server order', () => {
    expect(marksFor('uphold', [])).toEqual([]);
    expect(marksFor('void', [...both].reverse()).map((m) => m.event_id)).toEqual([42, 41]);
  });
});
