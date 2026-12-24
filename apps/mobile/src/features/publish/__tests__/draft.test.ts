// The publish draft's time rules (05 M18 "Validation", on M16 since S0-100; 03 §4.2 step 6, DL-6, DL-16):
// the 05:00–22:59 Asia/Beirut window, the span of at most 3 h, the minimum lead and the promise rule. The
// clock and the settings are arguments; the answers are codes, never sentences.
import { validateDraftTimes, type PublishRules, type TripDraftTimes } from '../draft';

// 03 §1.6's defaults: trip.publish_min_lead, trip.local_time_window, trip.max_promise_span.
const RULES: PublishRules = {
  minLeadMinutes: 30,
  localTimeWindow: { start: '05:00', end: '22:59' },
  maxPromiseSpanHours: 3,
  publishHorizonDays: 7,
};
const MIN = 60_000;
const at = (iso: string) => new Date(iso);
// Tue 1 Dec 2026: Beirut is UTC+2, so 05:30Z is 07:30 there. The evening before is "now".
const NOW = at('2026-11-30T16:00:00Z');
const DEP_0730 = at('2026-12-01T05:30:00Z');

const to = (departureAt: Date, latestArrivalAt: Date, usualDurationS?: number): TripDraftTimes => ({
  direction: 'to_campus',
  departureAt,
  latestArrivalAt,
  usualDurationS,
});
const from = (departureAt: Date): TripDraftTimes => ({ direction: 'from_campus', departureAt });
const plus = (date: Date, minutes: number) => new Date(date.getTime() + minutes * MIN);

describe('validateDraftTimes: the promise rule (05 M18, 03 §4.2 step 6)', () => {
  it('refuses 07:30 with "by 07:40" on a 22-minute leg: promise_impossible, 07:52 or later', () => {
    expect(validateDraftTimes(to(DEP_0730, plus(DEP_0730, 10), 22 * 60), NOW, RULES)).toEqual([
      {
        field: 'latestArrival',
        code: 'promise_impossible',
        minutes: 22,
        earliest: plus(DEP_0730, 22),
      },
    ]);
  });

  it('accepts the earliest time it names, 07:52', () => {
    expect(validateDraftTimes(to(DEP_0730, plus(DEP_0730, 22), 22 * 60), NOW, RULES)).toEqual([]);
  });

  it('rounds a drive of 21 min 10 s up to the minute: 22 min, 07:52', () => {
    const [issue] = validateDraftTimes(to(DEP_0730, plus(DEP_0730, 21), 1270), NOW, RULES);
    expect(issue).toMatchObject({ code: 'promise_impossible', minutes: 22 });
    expect(issue).toHaveProperty('earliest', plus(DEP_0730, 22));
  });

  it('refuses an arrival before the departure even with no drive time yet', () => {
    expect(validateDraftTimes(to(DEP_0730, plus(DEP_0730, -5)), NOW, RULES)).toEqual([
      { field: 'latestArrival', code: 'promise_impossible', minutes: 0, earliest: DEP_0730 },
    ]);
  });

  it('does not check the drive time before the quote gives one', () => {
    expect(validateDraftTimes(to(DEP_0730, plus(DEP_0730, 1)), NOW, RULES)).toEqual([]);
  });

  it('asks no promise of a trip from the campus', () => {
    expect(validateDraftTimes(from(DEP_0730), NOW, RULES)).toEqual([]);
  });

  it('ignores an arrival left on a draft that now leaves the campus', () => {
    const left: TripDraftTimes = {
      ...to(DEP_0730, plus(DEP_0730, -5), 1320),
      direction: 'from_campus',
    };
    expect(validateDraftTimes(left, NOW, RULES)).toEqual([]);
  });
});

describe('validateDraftTimes: the span (trip.max_promise_span)', () => {
  it('accepts a latest arrival exactly 3 h after the departure', () => {
    expect(validateDraftTimes(to(DEP_0730, plus(DEP_0730, 180), 1320), NOW, RULES)).toEqual([]);
  });

  it('refuses one 3 h 01 after it: invalid_input, max_promise_span', () => {
    expect(validateDraftTimes(to(DEP_0730, plus(DEP_0730, 181), 1320), NOW, RULES)).toEqual([
      { field: 'latestArrival', code: 'invalid_input', rule: 'max_promise_span' },
    ]);
  });

  it('reads the span from the settings', () => {
    const rules = { ...RULES, maxPromiseSpanHours: 1 };
    expect(validateDraftTimes(to(DEP_0730, plus(DEP_0730, 61), 1320), NOW, rules)).toEqual([
      { field: 'latestArrival', code: 'invalid_input', rule: 'max_promise_span' },
    ]);
  });
});

describe('validateDraftTimes: the 05:00–22:59 Asia/Beirut window (03 DL-6)', () => {
  const windowIssue = (field: string) => ({
    field,
    code: 'invalid_input',
    rule: 'local_time_window',
  });

  it('accepts 05:00 and refuses 04:59, in winter (UTC+2)', () => {
    expect(validateDraftTimes(from(at('2026-12-01T03:00:00Z')), NOW, RULES)).toEqual([]);
    expect(validateDraftTimes(from(at('2026-12-01T02:59:00Z')), NOW, RULES)).toEqual([
      windowIssue('departure'),
    ]);
  });

  it('accepts 05:00 and refuses 04:59, in summer (UTC+3): Beirut time, not a fixed offset', () => {
    const now = at('2026-06-30T12:00:00Z');
    expect(validateDraftTimes(from(at('2026-07-01T02:00:00Z')), now, RULES)).toEqual([]);
    expect(validateDraftTimes(from(at('2026-07-01T01:59:00Z')), now, RULES)).toEqual([
      windowIssue('departure'),
    ]);
  });

  it('accepts 22:59 and refuses 23:00', () => {
    expect(validateDraftTimes(from(at('2026-12-01T20:59:00Z')), NOW, RULES)).toEqual([]);
    expect(validateDraftTimes(from(at('2026-12-01T21:00:00Z')), NOW, RULES)).toEqual([
      windowIssue('departure'),
    ]);
  });

  it('holds the latest arrival to the window too: 22:30 with "by 23:05"', () => {
    const departure = at('2026-12-01T20:30:00Z');
    expect(validateDraftTimes(to(departure, plus(departure, 35), 600), NOW, RULES)).toEqual([
      windowIssue('latestArrival'),
    ]);
  });

  it('refuses an arrival after midnight: 22:30 with "by 00:10", inside the span', () => {
    const departure = at('2026-12-01T20:30:00Z');
    expect(validateDraftTimes(to(departure, plus(departure, 100), 600), NOW, RULES)).toEqual([
      windowIssue('latestArrival'),
    ]);
  });

  it('reads the window from the settings', () => {
    const rules = { ...RULES, localTimeWindow: { start: '08:00', end: '20:00' } };
    expect(validateDraftTimes(from(DEP_0730), NOW, rules)).toEqual([windowIssue('departure')]);
  });
});

describe('validateDraftTimes: the minimum lead (trip.publish_min_lead, 03 DL-16)', () => {
  const now = at('2026-12-01T05:00:10Z'); // 07:00:10 in Beirut

  it('refuses a departure 29 min from now: horizon_exceeded, min_lead, with the earliest minute', () => {
    expect(validateDraftTimes(from(plus(at('2026-12-01T05:00:00Z'), 29)), now, RULES)).toEqual([
      {
        field: 'departure',
        code: 'horizon_exceeded',
        rule: 'min_lead',
        minutes: 30,
        earliest: at('2026-12-01T05:31:00Z'),
      },
    ]);
  });

  it('accepts a departure exactly the lead from now, and one 31 min from now', () => {
    expect(validateDraftTimes(from(plus(now, 30)), now, RULES)).toEqual([]);
    expect(validateDraftTimes(from(plus(now, 31)), now, RULES)).toEqual([]);
  });

  it("reads the lead from the settings: the demo profile's 2 min accepts 3 min ahead", () => {
    const demo = { ...RULES, minLeadMinutes: 2 };
    expect(validateDraftTimes(from(plus(now, 3)), now, demo)).toEqual([]);
    expect(validateDraftTimes(from(plus(now, 1)), now, demo)).toMatchObject([
      { code: 'horizon_exceeded', rule: 'min_lead', minutes: 2 },
    ]);
  });

  it("reports each field's fault: a late departure and an impossible promise together", () => {
    const departure = plus(now, 10);
    expect(
      validateDraftTimes(to(departure, plus(departure, 5), 1320), now, RULES).map(
        (issue) => `${issue.field}:${issue.code}`,
      ),
    ).toEqual(['departure:horizon_exceeded', 'latestArrival:promise_impossible']);
  });
});

describe('validateDraftTimes: the publish horizon (trip.publish_horizon, 03 §4.2 step 6)', () => {
  const now = at('2026-12-01T05:00:00Z');
  const last = plus(now, 7 * 24 * 60);

  it('takes a departure exactly 7 days ahead and refuses a minute later', () => {
    expect(validateDraftTimes(from(last), now, RULES)).toEqual([]);
    expect(validateDraftTimes(from(plus(last, 1)), now, RULES)).toEqual([
      { field: 'departure', code: 'horizon_exceeded', rule: 'horizon', days: 7, latest: last },
    ]);
  });

  it('leaves a weekly draft alone', () => {
    expect(validateDraftTimes({ ...from(plus(last, 60)), weekly: true }, now, RULES)).toEqual([]);
  });
});
