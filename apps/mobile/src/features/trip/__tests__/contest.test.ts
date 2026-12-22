// M41's rules (05 M41, S0-116; B38): who may contest which mark, and the reasons each subject offers. The server takes
// only the two no-show subjects today (03 §3.12; late_arrival waits for B38c part 2b), so nothing else is offered.
import type { WrapUpBooking } from '@cousj/api-client';
import { CONTEST_REASON_CODES, LATE_CONTEST_REASON_CODES } from '@cousj/schemas';
import { CONTEST_REASON_KEYS, CONTEST_REASONS, contestOffer } from '../contest';

const NOW = new Date('2026-12-18T08:25:00+02:00');
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const UNTIL = '2026-12-19T07:51:00+02:00';

const seat = (over: Partial<WrapUpBooking> = {}): WrapUpBooking => ({
  bookingId: BOOKING,
  status: 'no_show',
  arrival: null,
  late: null,
  noShow: {
    by: 'passenger',
    at: '2026-12-18T07:52:00+02:00',
    contestUntil: UNTIL,
    status: 'pending',
  },
  rider: null,
  ...over,
});

describe('contestOffer', () => {
  it('lets the marked passenger contest their no-show mark inside its window', () => {
    expect(contestOffer(seat(), 'passenger', NOW)).toEqual({
      bookingId: BOOKING,
      subject: 'passenger_no_show',
      until: UNTIL,
    });
  });

  it('lets the driver contest the passenger\'s "driver didn\'t come" report', () => {
    const reported = seat({
      status: 'driver_no_show',
      noShow: {
        by: 'driver',
        at: '2026-12-18T07:52:00+02:00',
        contestUntil: UNTIL,
        status: 'pending',
      },
    });
    expect(contestOffer(reported, 'driver', NOW)).toEqual({
      bookingId: BOOKING,
      subject: 'driver_no_show',
      until: UNTIL,
    });
  });

  it('offers nothing to the side that made the mark', () => {
    expect(contestOffer(seat(), 'driver', NOW)).toBeNull();
    const reported = seat({
      status: 'driver_no_show',
      noShow: {
        by: 'driver',
        at: '2026-12-18T07:52:00+02:00',
        contestUntil: UNTIL,
        status: 'pending',
      },
    });
    expect(contestOffer(reported, 'passenger', NOW)).toBeNull();
  });

  it('offers nothing once the window has closed, or when the seat has no window', () => {
    expect(contestOffer(seat(), 'passenger', new Date(UNTIL))).toBeNull();
    const none = seat({
      noShow: {
        by: 'passenger',
        at: '2026-12-18T07:52:00+02:00',
        contestUntil: null,
        status: 'pending',
      },
    });
    expect(contestOffer(none, 'passenger', NOW)).toBeNull();
  });

  it.each(['confirmed', 'disputed', 'voided'] as const)(
    'offers nothing when the mark is %s',
    (status) => {
      const marked = seat({
        noShow: { by: 'passenger', at: '2026-12-18T07:52:00+02:00', contestUntil: UNTIL, status },
      });
      expect(contestOffer(marked, 'passenger', NOW)).toBeNull();
    },
  );

  it('offers nothing for a seat with no no-show mark, or a booking that is not a no-show', () => {
    expect(contestOffer(seat({ noShow: null }), 'passenger', NOW)).toBeNull();
    expect(contestOffer(seat({ status: 'disputed' }), 'passenger', NOW)).toBeNull();
    expect(contestOffer(seat({ status: 'completed' }), 'passenger', NOW)).toBeNull();
  });
});

describe('CONTEST_REASON_KEYS', () => {
  it('names every reason the server takes for each subject', () => {
    for (const subject of ['passenger_no_show', 'driver_no_show'] as const) {
      expect(Object.keys(CONTEST_REASON_KEYS[subject]).sort()).toEqual(
        [...CONTEST_REASON_CODES].sort(),
      );
    }
    expect(Object.keys(CONTEST_REASON_KEYS.late_arrival).sort()).toEqual(
      [...LATE_CONTEST_REASON_CODES].sort(),
    );
  });

  it("lists each subject's reasons in the order the design gives them", () => {
    expect(CONTEST_REASONS.late_arrival).toEqual([
      'accident_or_emergency',
      'road_closure',
      'police_check',
      'other',
    ]);
    expect(CONTEST_REASONS.passenger_no_show).toEqual([
      'i_was_there',
      'other_side_absent',
      'app_or_gps_error',
      'other',
    ]);
  });
});
