// The publish form's state (05 M16, M18 on M16 since S0-100, M19; B28): what the driver has chosen so far,
// how each choice changes it (05 M16 Accept: a new campus or direction clears the times) and when the route
// step may go on. The time rules are draft.ts's; this module only feeds them.
import type { PublishRules } from '../draft';
import {
  canLeaveRouteStep,
  initialPublishForm,
  publishFormReducer,
  repeatFirstDay,
  returnTripForm,
  routeStepIssues,
  SEATS_DEFAULT,
  type PublishForm,
} from '../form';

const RULES: PublishRules = {
  minLeadMinutes: 30,
  localTimeWindow: { start: '05:00', end: '22:59' },
  maxPromiseSpanHours: 3,
  publishHorizonDays: 7,
};
// Mon 12 Oct 2026, 09:41 in Beirut (UTC+3).
const NOW = new Date('2026-10-12T06:41:00Z');
const AFTERNOON = new Date('2026-10-12T11:00:00Z'); // 14:00 in Beirut
const DRIVE_22 = 22 * 60;

const filled = (patch: Partial<PublishForm> = {}): PublishForm => ({
  ...initialPublishForm(NOW, 'cst'),
  place: { label: 'Zouk Mosbeh, main road', lat: 33.95, lng: 35.62 },
  day: '2026-10-13',
  leaveAt: '07:30',
  arriveBy: '07:55',
  ...patch,
});

describe('the point', () => {
  it('is kept to 5 decimals, the value trip-quote and publish_trip both receive', () => {
    const form = publishFormReducer(initialPublishForm(NOW, 'cst'), {
      type: 'place',
      place: { label: 'Kaslik exit', lat: 33.981234567, lng: 35.617654321 },
    });
    expect(form.place).toEqual({ label: 'Kaslik exit', lat: 33.98123, lng: 35.61765 });
  });

  it('stays when the campus or the direction changes (the drive is quoted again)', () => {
    let form = filled();
    form = publishFormReducer(form, { type: 'campus', campusId: 'csh' });
    form = publishFormReducer(form, { type: 'direction', direction: 'from_campus' });
    expect(form.place).toEqual(filled().place);
  });
});

describe('the home point (02 S0-124b)', () => {
  const home = { label: 'Zouk Mosbeh', lat: 33.95123456, lng: 35.62 };

  it('fills an empty point, rounded as any point is', () => {
    const form = publishFormReducer(initialPublishForm(NOW, 'cst'), {
      type: 'prefill',
      place: home,
    });
    expect(form.place).toEqual({ label: 'Zouk Mosbeh', lat: 33.95123, lng: 35.62 });
  });

  it('never replaces a point the member chose', () => {
    expect(publishFormReducer(filled(), { type: 'prefill', place: home }).place).toEqual(
      filled().place,
    );
  });
});

describe('initialPublishForm', () => {
  it('starts to the campus before noon, today, with 3 seats and no point or time', () => {
    expect(initialPublishForm(NOW, 'cst')).toEqual({
      campusId: 'cst',
      direction: 'to_campus',
      place: null,
      day: '2026-10-12',
      leaveAt: null,
      arriveBy: null,
      seats: SEATS_DEFAULT,
      repeat: false,
    });
    expect(SEATS_DEFAULT).toBe(3);
  });

  it('starts from the campus at noon and after (07 §5.2, 05 "before 12:00, to the campus")', () => {
    expect(initialPublishForm(AFTERNOON, null).direction).toBe('from_campus');
  });

  it('turns at noon in Beirut: 11:59 to the campus, 12:00 from it', () => {
    expect(initialPublishForm(new Date('2026-10-12T08:59:00Z'), null).direction).toBe('to_campus');
    expect(initialPublishForm(new Date('2026-10-12T09:00:00Z'), null).direction).toBe(
      'from_campus',
    );
  });
});

describe('publishFormReducer', () => {
  it('clears both times when the campus changes, keeping the day and the point', () => {
    expect(publishFormReducer(filled(), { type: 'campus', campusId: 'csm' })).toEqual(
      filled({ campusId: 'csm', leaveAt: null, arriveBy: null }),
    );
  });

  it('clears both times when the direction changes', () => {
    expect(publishFormReducer(filled(), { type: 'direction', direction: 'from_campus' })).toEqual(
      filled({ direction: 'from_campus', leaveAt: null, arriveBy: null }),
    );
  });

  it('keeps the times when the same campus or direction is chosen again', () => {
    expect(publishFormReducer(filled(), { type: 'campus', campusId: 'cst' })).toEqual(filled());
    expect(publishFormReducer(filled(), { type: 'direction', direction: 'to_campus' })).toEqual(
      filled(),
    );
  });

  it('sets the point, the day, each time and the seats', () => {
    let form = initialPublishForm(NOW, 'cst');
    form = publishFormReducer(form, {
      type: 'place',
      place: { label: 'Jounieh, the port', lat: 33.98, lng: 35.61 },
    });
    form = publishFormReducer(form, { type: 'day', day: '2026-10-14' });
    form = publishFormReducer(form, { type: 'leaveAt', time: '08:00' });
    form = publishFormReducer(form, { type: 'arriveBy', time: '08:30' });
    form = publishFormReducer(form, { type: 'seats', seats: 2 });
    expect(form).toEqual({
      campusId: 'cst',
      direction: 'to_campus',
      place: { label: 'Jounieh, the port', lat: 33.98, lng: 35.61 },
      day: '2026-10-14',
      leaveAt: '08:00',
      arriveBy: '08:30',
      seats: 2,
      repeat: false,
    });
  });
});

describe('routeStepIssues: draft.ts on the chosen Beirut day', () => {
  it('has none before the departure is chosen', () => {
    expect(routeStepIssues(initialPublishForm(NOW, 'cst'), NOW, RULES, DRIVE_22)).toEqual([]);
  });

  it('names 10:11 for a 10:00 departure today at 09:41 (the M16 iPhone board)', () => {
    const form = filled({ day: '2026-10-12', leaveAt: '10:00', arriveBy: '10:30' });
    expect(routeStepIssues(form, NOW, RULES, DRIVE_22)).toEqual([
      {
        field: 'departure',
        code: 'horizon_exceeded',
        rule: 'min_lead',
        minutes: 30,
        earliest: new Date('2026-10-12T07:11:00Z'),
      },
    ]);
  });

  it('lets a weekly trip start today inside the lead: its first date is a week later (SE-1)', () => {
    const form = filled({ day: '2026-10-12', leaveAt: '10:00', arriveBy: '10:30', repeat: true });
    expect(routeStepIssues(form, NOW, RULES, DRIVE_22)).toEqual([]);
    expect(repeatFirstDay(form, NOW, RULES)).toBe('2026-10-19');
  });

  it('keeps the chosen day as the first date of a weekly trip outside the lead, and of a one-off', () => {
    expect(repeatFirstDay(filled({ repeat: true }), NOW, RULES)).toBe('2026-10-13');
    const oneOff = filled({ day: '2026-10-12', leaveAt: '10:00' });
    expect(repeatFirstDay(oneOff, NOW, RULES)).toBe('2026-10-12');
  });

  it('still refuses a weekly draft whose day has passed (left open over midnight)', () => {
    const form = filled({ day: '2026-10-11', leaveAt: '10:00', arriveBy: '10:30', repeat: true });
    expect(routeStepIssues(form, NOW, RULES, DRIVE_22)).toMatchObject([{ rule: 'min_lead' }]);
  });

  it('names 07:52 for "by 07:40" after a 07:30 departure on a 22-minute leg (05 M18 Accept)', () => {
    const form = filled({ arriveBy: '07:40' });
    expect(routeStepIssues(form, NOW, RULES, DRIVE_22)).toEqual([
      {
        field: 'latestArrival',
        code: 'promise_impossible',
        minutes: 22,
        earliest: new Date('2026-10-13T04:52:00Z'),
      },
    ]);
  });

  it('ignores the arrival time of a trip from the campus', () => {
    const form = filled({ direction: 'from_campus', leaveAt: '17:30', arriveBy: '07:00' });
    expect(routeStepIssues(form, NOW, RULES, DRIVE_22)).toEqual([]);
  });
});

describe('routeStepIssues: the publish horizon (03 §4.2 steps 6 and 7)', () => {
  // NOW is Mon 12 Oct 2026, 09:41 in Beirut; 17:00 a week on is past 7 × 24 h.
  const lastDayLate = { day: '2026-10-19', leaveAt: '17:00', direction: 'from_campus' as const };

  it('refuses a one-off there', () => {
    expect(routeStepIssues(filled(lastDayLate), NOW, RULES)).toMatchObject([{ rule: 'horizon' }]);
  });

  it('keeps a weekly trip: the server makes its dates as they come inside the horizon', () => {
    expect(routeStepIssues(filled({ ...lastDayLate, repeat: true }), NOW, RULES)).toEqual([]);
  });
});

describe('canLeaveRouteStep (05 M16 Accept: Next is off until the step is complete and clean)', () => {
  const ok = (form: PublishForm) =>
    canLeaveRouteStep(form, routeStepIssues(form, NOW, RULES, DRIVE_22));

  it('goes on with a campus, a point, a departure and, to the campus, a promise', () => {
    expect(ok(filled())).toBe(true);
  });

  it('goes on from the campus without a promise', () => {
    expect(ok(filled({ direction: 'from_campus', arriveBy: null }))).toBe(true);
  });

  it('stays off without a campus, a point, a departure or, to the campus, a promise', () => {
    expect(ok(filled({ campusId: null }))).toBe(false);
    expect(ok(filled({ place: null }))).toBe(false);
    expect(ok(filled({ leaveAt: null }))).toBe(false);
    expect(ok(filled({ arriveBy: null }))).toBe(false);
  });

  it('stays off while a field is in error (S0-101)', () => {
    expect(ok(filled({ arriveBy: '07:40' }))).toBe(false);
  });
});

describe('returnTripForm (05 M21 Add the return trip)', () => {
  it('leaves the same campus for the same point on the same day, with no time and the same seats', () => {
    const there = filled({ seats: 2 });
    expect(returnTripForm(there)).toEqual({
      ...there,
      direction: 'from_campus',
      leaveAt: null,
      arriveBy: null,
    });
  });

  it('is a new form the reducer can take whole', () => {
    const back = returnTripForm(filled());
    expect(publishFormReducer(filled(), { type: 'replace', form: back })).toBe(back);
  });
});

describe('the weekly choice (05 M16 "Every week", S0-101)', () => {
  it('starts off, and the switch sets it', () => {
    const form = filled();
    expect(form.repeat).toBe(false);
    const on = publishFormReducer(form, { type: 'repeat', repeat: true });
    expect(on).toEqual({ ...form, repeat: true });
    expect(publishFormReducer(on, { type: 'repeat', repeat: false }).repeat).toBe(false);
  });

  it('survives a new day, a new direction and a new campus, which clear the times only', () => {
    const on = filled({ repeat: true });
    expect(publishFormReducer(on, { type: 'day', day: '2026-10-14' }).repeat).toBe(true);
    const flipped = publishFormReducer(on, { type: 'direction', direction: 'from_campus' });
    expect(flipped).toMatchObject({ repeat: true, leaveAt: null, arriveBy: null });
    expect(publishFormReducer(on, { type: 'campus', campusId: 'other' }).repeat).toBe(true);
  });

  it('is kept by the return trip, the same day and weekly choice (05 M21)', () => {
    expect(returnTripForm(filled({ repeat: true }))).toMatchObject({
      repeat: true,
      direction: 'from_campus',
      leaveAt: null,
    });
  });
});
