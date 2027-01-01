// M40's view model (05 M40, S0-116, B38c): the title from the server's arrival instant and the line for each seat.
import type { TripWrapUp, WrapUpBooking } from '@cousj/api-client';
import type { TripContest } from '@cousj/schemas';
import { driverSeatMarked, passengerSeatMarked, wrapUpView } from '../trip-wrap-up';

const NOW = new Date('2026-12-18T08:25:00+02:00');
const seat = (over: Partial<WrapUpBooking> = {}): WrapUpBooking => ({
  bookingId: '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c',
  status: 'completed',
  arrival: { at: '2026-12-18T07:52:00+02:00', source: 'driver_tap' },
  late: null,
  noShow: null,
  rider: { id: 'u1', firstName: 'Jad', lastName: 'Tannous', verified: true },
  ...over,
});
const wrapUp = (bookings: WrapUpBooking[], over: Partial<TripWrapUp> = {}): TripWrapUp => ({
  tripId: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  tripStatus: 'arrived',
  arrivedAt: '2026-12-18T07:52:00+02:00',
  bookings,
  ...over,
});
const lineOf = (w: TripWrapUp, viewer: 'driver' | 'passenger') =>
  wrapUpView(w, { viewer, campus: 'CST', direction: 'to_campus', now: NOW }).seats[0]?.line;

describe('wrapUpView title', () => {
  it('says where and when the trip arrived, in Beirut time, for a trip to a campus', () => {
    const view = wrapUpView(wrapUp([seat()]), {
      viewer: 'driver',
      campus: 'CST',
      direction: 'to_campus',
      now: NOW,
    });
    expect(view.title).toEqual({ key: 'wrapup.title', params: { campus: 'CST', time: '07:52' } });
  });

  it("shows the campus's code in the title and says its name aloud (the M40 board)", () => {
    const view = wrapUpView(wrapUp([seat()]), {
      viewer: 'driver',
      campus: 'CST Mar Roukoz',
      campusCode: 'CST',
      direction: 'to_campus',
      now: NOW,
    });
    expect(view.title.params.campus).toBe('CST');
    expect(view.title.spoken?.campus).toBe('CST Mar Roukoz');
  });

  it('does not name the campus for a trip from it (the end is the passenger drop-offs)', () => {
    const view = wrapUpView(wrapUp([seat()]), {
      viewer: 'passenger',
      campus: 'CST',
      direction: 'from_campus',
      now: NOW,
    });
    expect(view.title).toEqual({ key: 'wrapup.title.from', params: { time: '07:52' } });
  });

  it('has a title with no time while the server has no arrival instant', () => {
    const view = wrapUpView(wrapUp([seat()], { arrivedAt: null }), {
      viewer: 'driver',
      campus: 'CST',
      direction: 'to_campus',
      now: NOW,
    });
    expect(view.title).toEqual({ key: 'wrapup.title.noTime', params: { campus: 'CST' } });
    const from = wrapUpView(wrapUp([seat()], { arrivedAt: null }), {
      viewer: 'driver',
      campus: 'CST',
      direction: 'from_campus',
      now: NOW,
    });
    expect(from.title).toEqual({ key: 'wrapup.title.from.noTime', params: {} });
  });
});

describe('wrapUpView title of an interrupted trip (TR-7)', () => {
  it('claims no arrival at the campus', () => {
    const view = wrapUpView(wrapUp([seat()], { tripStatus: 'cancelled', arrivedAt: null }), {
      viewer: 'driver',
      campus: 'CST',
      direction: 'to_campus',
      now: NOW,
    });
    expect(view.title).toEqual({ key: 'wrapup.title.from.noTime', params: {} });
  });
});

describe('wrapUpView of an interrupted trip on which a seat completed and another is marked (TR-7, B38)', () => {
  const view = (viewer: 'driver' | 'passenger', bookings: WrapUpBooking[]) =>
    wrapUpView(wrapUp(bookings, { tripStatus: 'cancelled', arrivedAt: null }), {
      viewer,
      campus: 'CST',
      direction: 'to_campus',
      now: NOW,
    });
  const marked = seat({
    bookingId: 'b2',
    status: 'no_show',
    arrival: null,
    noShow: {
      by: 'passenger',
      at: '2026-12-18T07:30:00+02:00',
      contestUntil: '2026-12-19T07:30:00+02:00',
      status: 'pending',
    },
  });

  it("keeps the driver's completed seat in the list and says nothing is empty", () => {
    const v = view('driver', [seat()]);
    expect(v.seats.map((s) => [s.bookingId, s.line.key])).toEqual([
      [seat().bookingId, 'wrapup.seat.dropped'],
    ]);
  });

  it('keeps both rows and the finished title when a completed seat and a marked seat are answered together', () => {
    const v = view('driver', [seat(), marked]);
    expect(v.seats).toHaveLength(2);
    expect(v.title).toEqual({ key: 'wrapup.title.from.noTime', params: {} });
  });

  it('still reads « still under way » for the same two seats while the trip runs', () => {
    const v = wrapUpView(wrapUp([seat(), marked], { tripStatus: 'in_progress', arrivedAt: null }), {
      viewer: 'driver',
      campus: 'CST',
      direction: 'to_campus',
      now: NOW,
    });
    expect(v.seats).toHaveLength(1);
    expect(v.title).toEqual({ key: 'wrapup.title.underWay', params: {} });
  });
});

describe('wrapUpView seat lines', () => {
  it('a dropped-off seat that was not measured says only that', () => {
    expect(lineOf(wrapUp([seat()]), 'driver')).toEqual({ key: 'wrapup.seat.dropped', tone: 'ok' });
  });

  it('a measured seat with no minutes over is on time', () => {
    const w = wrapUp([
      seat({ late: { minutes: 0, mark: false, markStatus: null, contestUntil: null } }),
    ]);
    expect(lineOf(w, 'driver')).toEqual({ key: 'wrapup.seat.onTime', tone: 'ok' });
    expect(lineOf(w, 'passenger')).toEqual({ key: 'wrapup.seat.onTime', tone: 'ok' });
  });

  it('a late-arrival mark is said to the driver with the minutes and the word mark', () => {
    const w = wrapUp([
      seat({
        late: {
          minutes: 6,
          mark: true,
          markStatus: 'pending',
          contestUntil: '2026-12-19T07:52:00+02:00',
        },
      }),
    ]);
    expect(lineOf(w, 'driver')).toEqual({
      key: 'wrapup.late.mark',
      params: { n: 6 },
      tone: 'late',
    });
  });

  it("the passenger's late line says the minutes after the promise, not the driver's mark", () => {
    const w = wrapUp([
      seat({ late: { minutes: 8, mark: true, markStatus: 'pending', contestUntil: null } }),
    ]);
    expect(lineOf(w, 'passenger')).toEqual({
      key: 'wrapup.late.rider',
      params: { n: 8 },
      tone: 'late',
    });
  });

  it('minutes late inside the 5-minute grace, with no mark, are on time', () => {
    for (const minutes of [1, 3, 5]) {
      const w = wrapUp([
        seat({ late: { minutes, mark: false, markStatus: null, contestUntil: null } }),
      ]);
      expect(lineOf(w, 'driver')).toEqual({ key: 'wrapup.seat.onTime', tone: 'ok' });
      expect(lineOf(w, 'passenger')).toEqual({ key: 'wrapup.seat.onTime', tone: 'ok' });
    }
  });

  it('minutes past the grace with no mark standing (a voided mark) are the minutes only', () => {
    const w = wrapUp([
      seat({ late: { minutes: 6, mark: false, markStatus: null, contestUntil: null } }),
    ]);
    expect(lineOf(w, 'driver')).toEqual({
      key: 'wrapup.late.driver',
      params: { n: 6 },
      tone: 'neutral',
    });
    expect(lineOf(w, 'passenger')).toEqual({
      key: 'wrapup.late.rider',
      params: { n: 6 },
      tone: 'neutral',
    });
  });

  it('no-show seats read from each side', () => {
    const noShow = { by: 'driver' as const, at: '2026-12-18T07:50:00+02:00', contestUntil: null };
    const w = wrapUp([
      seat({ status: 'no_show', arrival: null, noShow: { ...noShow, status: 'pending' } }),
    ]);
    expect(lineOf(w, 'driver')).toEqual({ key: 'wrapup.seat.noShow.driver', tone: 'bad' });
    expect(lineOf(w, 'passenger')).toEqual({ key: 'wrapup.seat.noShow.rider', tone: 'bad' });
    const missed = wrapUp([seat({ status: 'driver_no_show', arrival: null })]);
    expect(lineOf(missed, 'driver')).toEqual({
      key: 'wrapup.seat.driverNoShow.driver',
      tone: 'bad',
    });
    expect(lineOf(missed, 'passenger')).toEqual({
      key: 'wrapup.seat.driverNoShow.rider',
      tone: 'bad',
    });
  });

  it('a contested seat is under review; a seat still in the car or not picked up says so', () => {
    expect(lineOf(wrapUp([seat({ status: 'disputed', arrival: null })]), 'driver')?.key).toBe(
      'wrapup.seat.review',
    );
    expect(lineOf(wrapUp([seat({ status: 'boarded', arrival: null })]), 'driver')?.key).toBe(
      'wrapup.seat.boarded',
    );
    expect(lineOf(wrapUp([seat({ status: 'confirmed', arrival: null })]), 'driver')?.key).toBe(
      'wrapup.seat.waiting',
    );
  });
});

describe('wrapUpView riders', () => {
  it("names each rider in full with the mark for the driver, and shows no name to a passenger's own seat", () => {
    const view = wrapUpView(
      wrapUp([
        seat(),
        seat({
          bookingId: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
          rider: { id: 'u2', firstName: 'Lea', lastName: 'Azar', verified: false },
        }),
      ]),
      { viewer: 'driver', campus: 'CST', direction: 'to_campus', now: NOW },
    );
    expect(view.seats.map((s) => s.rider)).toEqual([
      { name: 'Jad Tannous', verified: true },
      { name: 'Lea Azar', verified: false },
    ]);
    const own = wrapUpView(wrapUp([seat({ rider: null })]), {
      viewer: 'passenger',
      campus: 'CST',
      direction: 'to_campus',
      now: NOW,
    });
    expect(own.seats[0]?.rider).toBeNull();
  });
});

describe('wrapUpView contest offer (M41)', () => {
  const marked = seat({
    status: 'no_show',
    noShow: {
      by: 'passenger',
      at: '2026-12-18T07:52:00+02:00',
      contestUntil: '2026-12-19T07:51:00+02:00',
      status: 'pending',
    },
  });
  const view = (viewer: 'driver' | 'passenger', now = NOW) =>
    wrapUpView(wrapUp([marked]), { viewer, campus: 'CST', direction: 'to_campus', now });

  it("carries the passenger's offer on the marked seat, and none for the driver", () => {
    expect(view('passenger').seats[0]?.contest).toEqual({
      bookingId: marked.bookingId,
      subject: 'passenger_no_show',
      until: '2026-12-19T07:51:00+02:00',
    });
    expect(view('driver').seats[0]?.contest).toBeNull();
  });

  it('drops the offer once the clock reaches the end of the window', () => {
    expect(view('passenger', new Date('2026-12-19T07:51:00+02:00')).seats[0]?.contest).toBeNull();
  });

  it('reads a contest sent from this phone as under review, with no link', () => {
    const sent = wrapUpView(wrapUp([marked]), {
      viewer: 'passenger',
      campus: 'CST',
      direction: 'to_campus',
      now: NOW,
      contested: [marked.bookingId],
    });
    expect(sent.seats[0]?.line).toEqual({ key: 'wrapup.seat.review', tone: 'neutral' });
    expect(sent.seats[0]?.contest).toBeNull();
  });
});

describe('wrapUpView late-arrival contest (M41)', () => {
  const LATE_UNTIL = '2026-12-19T07:52:00+02:00';
  const late = (over: Partial<NonNullable<WrapUpBooking['late']>> = {}) => ({
    minutes: 8,
    mark: true,
    markStatus: 'pending' as const,
    contestUntil: LATE_UNTIL,
    ...over,
  });
  const two = (first = late(), second = late()) =>
    wrapUp([seat({ bookingId: 'b1', late: first }), seat({ bookingId: 'b2', late: second })]);
  const view = (w: TripWrapUp, viewer: 'driver' | 'passenger', extra = {}) =>
    wrapUpView(w, { viewer, campus: 'CST', direction: 'to_campus', now: NOW, ...extra });

  it("offers the driver one contest for the trip's mark, on the first measured seat only", () => {
    const seats = view(two(), 'driver').seats;
    expect(seats[0]?.contest).toEqual({
      bookingId: 'b1',
      subject: 'late_arrival',
      until: LATE_UNTIL,
    });
    expect(seats[1]?.contest).toBeNull();
  });

  it('skips a seat with no mark and offers the next one that carries it', () => {
    const w = two(late({ mark: false, markStatus: null }), late());
    expect(view(w, 'driver').seats.map((s) => s.contest?.bookingId ?? null)).toEqual([null, 'b2']);
  });

  it('offers a passenger nothing, and nothing once the mark is under review, confirmed or the window is over', () => {
    expect(view(two(), 'passenger').seats.map((s) => s.contest)).toEqual([null, null]);
    for (const markStatus of ['disputed', 'confirmed'] as const) {
      expect(
        view(two(late({ markStatus }), late({ markStatus })), 'driver').seats[0]?.contest,
      ).toBeNull();
    }
    const later = wrapUpView(two(), {
      viewer: 'driver',
      campus: 'CST',
      direction: 'to_campus',
      now: new Date(LATE_UNTIL),
    });
    expect(later.seats[0]?.contest).toBeNull();
  });

  it('reads the mark as under review for the driver, with the minutes kept, once it is disputed', () => {
    const w = two(late({ markStatus: 'disputed' }), late({ markStatus: 'disputed' }));
    expect(view(w, 'driver').seats[0]?.line).toEqual({
      key: 'wrapup.late.review',
      params: { n: 8 },
      tone: 'late',
    });
  });

  it('tells the passenger the mark is contested and under review, with the minutes, and no text of the driver', () => {
    const w = two(late({ markStatus: 'disputed' }), late({ markStatus: 'disputed' }));
    expect(view(w, 'passenger').seats[0]?.line).toEqual({
      key: 'wrapup.late.riderReview',
      params: { n: 8 },
      tone: 'late',
    });
  });

  it('keeps the passenger line plain while the mark is pending or once it stands, and when no mark is sent', () => {
    for (const markStatus of ['pending', 'confirmed', null] as const) {
      expect(
        view(two(late({ markStatus }), late({ markStatus })), 'passenger').seats[0]?.line.key,
      ).toBe('wrapup.late.rider');
    }
    // a voided mark is not sent at all: the passenger reads the plain minutes, not a mark
    const voided = view(two(late({ mark: false, markStatus: null }), late()), 'passenger').seats[0]
      ?.line;
    expect(voided).toEqual({ key: 'wrapup.late.rider', params: { n: 8 }, tone: 'neutral' });
  });

  it("does not read a contest sent from the driver's phone onto a passenger line", () => {
    const sent = view(two(), 'passenger', { lateContested: true });
    expect(sent.seats[0]?.line.key).toBe('wrapup.late.rider');
  });

  it('reads it as under review at once when the contest was sent from this phone', () => {
    const sent = view(two(), 'driver', { lateContested: true });
    expect(sent.seats.map((s) => s.line.key)).toEqual(['wrapup.late.review', 'wrapup.late.review']);
    expect(sent.seats.map((s) => s.contest)).toEqual([null, null]);
  });
});

describe('wrapUpView withdraw offer (M41: the opener takes the contest back)', () => {
  const DISPUTE = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
  const disputed = seat({
    status: 'disputed',
    noShow: {
      by: 'passenger',
      at: '2026-12-18T07:52:00+02:00',
      contestUntil: '2026-12-19T07:51:00+02:00',
      status: 'disputed',
    },
  });
  const contest = (over: Partial<TripContest> = {}): TripContest => ({
    disputeId: DISPUTE,
    bookingId: disputed.bookingId,
    subject: 'passenger_no_show',
    openedRole: 'passenger',
    status: 'open',
    ...over,
  });
  const view = (
    viewer: 'driver' | 'passenger',
    contests: readonly TripContest[],
    w: TripWrapUp = wrapUp([disputed]),
  ) => wrapUpView(w, { viewer, campus: 'CST', direction: 'to_campus', now: NOW, contests });

  it("offers the opener of a contest the withdrawal, on the seat's under-review line", () => {
    expect(view('passenger', [contest()]).seats[0]?.withdraw).toEqual({ disputeId: DISPUTE });
    expect(view('passenger', [contest()]).seats[0]?.line.key).toBe('wrapup.seat.review');
  });

  it('offers nothing before the contests are read, or to the side that did not open it', () => {
    expect(
      wrapUpView(wrapUp([disputed]), {
        viewer: 'passenger',
        campus: 'CST',
        direction: 'to_campus',
        now: NOW,
      }).seats[0]?.withdraw,
    ).toBeNull();
    expect(view('driver', [contest()]).seats[0]?.withdraw).toBeNull();
    expect(view('passenger', [contest({ openedRole: 'driver' })]).seats[0]?.withdraw).toBeNull();
  });

  it("offers nothing for another seat's contest, or on a seat that is not under review", () => {
    expect(view('passenger', [contest({ bookingId: 'b-other' })]).seats[0]?.withdraw).toBeNull();
    const plain = wrapUp([seat()]);
    expect(
      view('passenger', [contest({ bookingId: plain.bookings[0]?.bookingId ?? null })], plain)
        .seats[0]?.withdraw,
    ).toBeNull();
  });

  it("puts the driver's late-arrival withdrawal on the first seat whose mark is under review, once", () => {
    const late = { minutes: 8, mark: true, markStatus: 'disputed' as const, contestUntil: null };
    const w = wrapUp([seat({ bookingId: 'b1', late }), seat({ bookingId: 'b2', late })]);
    const lateContest = contest({ bookingId: null, subject: 'late_arrival', openedRole: 'driver' });
    const seats = view('driver', [lateContest], w).seats;
    expect(seats[0]?.withdraw).toEqual({ disputeId: DISPUTE });
    expect(seats[1]?.withdraw).toBeNull();
    expect(view('passenger', [lateContest], w).seats[0]?.withdraw).toBeNull();
  });

  it('offers nothing for a withdrawn contest, and no new contest link on its mark (one contest per mark, ever)', () => {
    const pending = seat({
      status: 'no_show',
      noShow: {
        by: 'passenger',
        at: '2026-12-18T07:52:00+02:00',
        contestUntil: '2026-12-19T07:51:00+02:00',
        status: 'pending',
      },
    });
    const w = wrapUp([pending]);
    const withdrawn = contest({ bookingId: pending.bookingId, status: 'withdrawn' });
    expect(view('passenger', [], w).seats[0]?.contest).not.toBeNull();
    expect(view('passenger', [withdrawn], w).seats[0]?.contest).toBeNull();
    expect(view('passenger', [withdrawn], w).seats[0]?.withdraw).toBeNull();
    // A withdrawn row hides the open row of the same dispute (the phone's own record wins over an older read).
    const still = wrapUp([disputed]);
    expect(
      view('passenger', [{ ...contest(), status: 'withdrawn' }, contest()], still).seats[0]
        ?.withdraw,
    ).toBeNull();
  });

  it("closes the driver's late-arrival contest link once it was withdrawn", () => {
    const late = {
      minutes: 8,
      mark: true,
      markStatus: 'pending' as const,
      contestUntil: '2026-12-19T07:51:00+02:00',
    };
    const w = wrapUp([seat({ bookingId: 'b1', late })]);
    const lateWithdrawn = contest({
      bookingId: null,
      subject: 'late_arrival',
      openedRole: 'driver',
      status: 'withdrawn',
    });
    expect(view('driver', [], w).seats[0]?.contest).not.toBeNull();
    expect(view('driver', [lateWithdrawn], w).seats[0]?.contest).toBeNull();
  });

  it('reads a withdrawn contest as over: not "under review", whatever this phone or an older read says', () => {
    const marked = (by: 'passenger' | 'driver', status: 'pending' | 'disputed') =>
      seat({
        status: 'disputed',
        noShow: {
          by,
          at: '2026-12-18T07:52:00+02:00',
          contestUntil: '2026-12-19T07:51:00+02:00',
          status,
        },
      });
    const withdrawn = [contest({ status: 'withdrawn' })];
    // An older read still says "disputed": the passenger's mark and the driver's report go back to their own lines.
    const old = view('passenger', withdrawn, wrapUp([marked('passenger', 'disputed')])).seats[0];
    expect(old?.line.key).toBe('wrapup.seat.noShow.rider');
    expect(old?.withdraw).toBeNull();
    expect(old?.contest).toBeNull();
    expect(
      view(
        'driver',
        [contest({ status: 'withdrawn', openedRole: 'driver' })],
        wrapUp([marked('driver', 'disputed')]),
      ).seats[0]?.line.key,
    ).toBe('wrapup.seat.driverNoShow.driver');
    // The contest was sent from this phone, then taken back (the answer may even have been lost): no "under review".
    const sent = wrapUpView(
      wrapUp([seat({ status: 'no_show', noShow: marked('passenger', 'pending').noShow })]),
      {
        viewer: 'passenger',
        campus: 'CST',
        direction: 'to_campus',
        now: NOW,
        contested: [disputed.bookingId],
        contests: withdrawn,
      },
    );
    expect(sent.seats[0]?.line.key).toBe('wrapup.seat.noShow.rider');
  });

  it("reads the driver's withdrawn late-arrival contest as the plain mark, sent from this phone or not", () => {
    const late = (markStatus: 'pending' | 'disputed') => ({
      minutes: 8,
      mark: true,
      markStatus,
      contestUntil: '2026-12-19T07:51:00+02:00',
    });
    const lateWithdrawn = contest({
      bookingId: null,
      subject: 'late_arrival',
      openedRole: 'driver',
      status: 'withdrawn',
    });
    const options = {
      viewer: 'driver' as const,
      campus: 'CST',
      direction: 'to_campus' as const,
      now: NOW,
    };
    const old = wrapUpView(wrapUp([seat({ late: late('disputed') })]), {
      ...options,
      contests: [lateWithdrawn],
    });
    expect(old.seats[0]?.line.key).toBe('wrapup.late.mark');
    expect(old.seats[0]?.withdraw).toBeNull();
    const sent = wrapUpView(wrapUp([seat({ late: late('pending') })]), {
      ...options,
      lateContested: true,
      contests: [lateWithdrawn],
    });
    expect(sent.seats[0]?.line.key).toBe('wrapup.late.mark');
    expect(sent.seats[0]?.contest).toBeNull();
  });

  it('keeps a seat under review while another dispute is still open on it after a withdrawal', () => {
    // The mark went back to pending, then a conflicting report opened a system dispute: staff still decide.
    const reviewed = seat({
      status: 'disputed',
      noShow: {
        by: 'driver',
        at: '2026-12-18T07:52:00+02:00',
        contestUntil: '2026-12-19T07:51:00+02:00',
        status: 'disputed',
      },
    });
    const rows = [
      contest({ status: 'withdrawn', openedRole: 'driver' }),
      contest({
        disputeId: 'aaaa0000-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
        subject: 'other',
        openedRole: 'system',
      }),
    ];
    for (const viewer of ['driver', 'passenger'] as const) {
      expect(view(viewer, rows, wrapUp([reviewed])).seats[0]?.line.key).toBe('wrapup.seat.review');
    }
  });
});

describe('wrapUpView while the trip is still under way (05 M39, M40)', () => {
  const underWay = (bookings: WrapUpBooking[], viewer: 'driver' | 'passenger') =>
    wrapUpView(wrapUp(bookings, { tripStatus: 'in_progress', arrivedAt: null }), {
      viewer,
      campus: 'CST',
      direction: 'to_campus',
      now: NOW,
    });
  const mark = (by: 'driver' | 'passenger', status: 'pending' | 'disputed' = 'pending') => ({
    by,
    at: '2026-12-18T07:52:00+02:00',
    contestUntil: '2026-12-19T07:52:00+02:00',
    status,
  });

  it('tells a passenger marked absent so, whether or not the mark was contested', () => {
    const pending = seat({ status: 'no_show', arrival: null, noShow: mark('passenger') });
    expect(underWay([pending], 'passenger').title.key).toBe('wrapup.title.absent');
    const contested = seat({
      status: 'disputed',
      arrival: null,
      noShow: mark('passenger', 'disputed'),
    });
    expect(underWay([contested], 'passenger').title.key).toBe('wrapup.title.absent');
  });

  it("tells a driver the passenger's report, and does not say it of a mark the driver gave", () => {
    const reported = seat({ status: 'driver_no_show', arrival: null, noShow: mark('driver') });
    expect(underWay([reported], 'driver').title.key).toBe('wrapup.title.driverMark');
    const gave = seat({ status: 'disputed', arrival: null, noShow: mark('passenger', 'disputed') });
    expect(underWay([gave], 'driver').title.key).toBe('wrapup.title.underWay');
  });

  it('does not call a passenger absent who reported the driver and was contested', () => {
    const seatOf = seat({ status: 'disputed', arrival: null, noShow: mark('driver', 'disputed') });
    expect(underWay([seatOf], 'passenger').title.key).toBe('wrapup.title.underWay');
  });

  it('gives a passenger dropped off the usual title, without a time', () => {
    expect(underWay([seat()], 'passenger').title).toEqual({
      key: 'wrapup.title.noTime',
      params: { campus: 'CST' },
    });
  });

  it('lists only the seats that have an outcome for the driver, not the riders still ahead', () => {
    const ahead = seat({
      bookingId: 'a0000000-0000-4000-8000-000000000001',
      status: 'confirmed',
      arrival: null,
    });
    const aboard = seat({
      bookingId: 'a0000000-0000-4000-8000-000000000002',
      status: 'boarded',
      arrival: null,
    });
    const reported = seat({
      bookingId: 'a0000000-0000-4000-8000-000000000003',
      status: 'driver_no_show',
      arrival: null,
      noShow: mark('driver'),
    });
    expect(underWay([ahead, aboard, reported], 'driver').seats.map((s) => s.bookingId)).toEqual([
      'a0000000-0000-4000-8000-000000000003',
    ]);
  });
});

describe('an interrupted trip (cancelled)', () => {
  const interrupted = (viewer: 'driver' | 'passenger') =>
    wrapUpView(
      wrapUp(
        [
          seat({
            status: 'no_show',
            arrival: null,
            noShow: {
              by: 'passenger',
              at: '2026-12-18T07:30:00+02:00',
              contestUntil: '2026-12-19T07:30:00+02:00',
              status: 'pending',
            },
          }),
        ],
        { tripStatus: 'cancelled', arrivedAt: null },
      ),
      { viewer, campus: 'CST', direction: 'to_campus', now: NOW },
    );

  it('titles a marked passenger\'s sheet as the mid-trip one, never "Arrived"', () => {
    expect(interrupted('passenger').title).toEqual({ key: 'wrapup.title.absent', params: {} });
  });

  it('knows a mark only where the page can be sure of it', () => {
    expect(passengerSeatMarked('in_progress', 'disputed')).toBe(true);
    expect(passengerSeatMarked('cancelled', 'disputed')).toBe(false);
    expect(passengerSeatMarked('cancelled', 'no_show')).toBe(true);
    expect(passengerSeatMarked('cancelled', 'cancelled_by_driver')).toBe(false);
    expect(driverSeatMarked('in_progress', 'disputed')).toBe(true);
    expect(driverSeatMarked('cancelled', 'disputed')).toBe(false);
    expect(driverSeatMarked('cancelled', 'driver_no_show')).toBe(true);
  });
});
