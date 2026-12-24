// The "Where to?" form (05 M22, S0-68, S0-90; B30): the passenger's campus, direction, point, day and time
// so far, how each choice changes them (05 M22 Accept: a new campus keeps the point) and when Search may
// run (campus, point, time and day all set). The server ranks; this module only holds the choices.
import { canSearch, findFormReducer, initialFindForm, type FindForm } from '../form';

// Mon 12 Oct 2026, 09:41 in Beirut (UTC+3).
const NOW = new Date('2026-10-12T06:41:00Z');
const NOON = new Date('2026-10-12T09:00:00Z'); // 12:00 in Beirut
const LATE_MORNING = new Date('2026-10-12T08:59:00Z'); // 11:59 in Beirut
// The point M17 handed back (lib/pin-result.ts): its label and where it is.
const PLACE = { label: 'Zouk Mosbeh, main road', lat: 33.96512, lng: 35.61234 };

const filled = (patch: Partial<FindForm> = {}): FindForm => ({
  ...initialFindForm(NOW, 'id-CXA', PLACE),
  time: '07:55',
  ...patch,
});

describe('initialFindForm', () => {
  it('starts today, to the campus before noon, with the campus and point it is given and no time', () => {
    expect(initialFindForm(NOW, 'id-CXA', PLACE)).toEqual({
      campusId: 'id-CXA',
      direction: 'to_campus',
      place: PLACE,
      day: '2026-10-12',
      time: null,
      weekly: false,
    });
  });

  it('leaves the campus from 12:00 in Beirut, and goes to it until 11:59', () => {
    expect(initialFindForm(NOON).direction).toBe('from_campus');
    expect(initialFindForm(LATE_MORNING).direction).toBe('to_campus');
  });

  // 05 M22: "default by Beirut time ... remembered for the session", and the route's `direction` link parameter.
  it('takes the direction it is given over the hour of the day', () => {
    expect(initialFindForm(NOON, null, null, 'to_campus').direction).toBe('to_campus');
    expect(initialFindForm(NOW, null, null, 'from_campus').direction).toBe('from_campus');
  });

  it('has no campus and no point when none is given (the campus step first)', () => {
    expect(initialFindForm(NOW)).toMatchObject({ campusId: null, place: null });
  });

  it("takes the Beirut day, not the phone's: 23:30 UTC on the 11th is the 12th in Beirut", () => {
    expect(initialFindForm(new Date('2026-10-11T23:30:00Z')).day).toBe('2026-10-12');
  });
});

describe('findFormReducer', () => {
  it('a new campus keeps the point, the day and the time (05 M22 Accept)', () => {
    const form = filled({ day: '2026-10-13' });
    expect(findFormReducer(form, { type: 'campus', campusId: 'id-CXB' })).toEqual({
      ...form,
      campusId: 'id-CXB',
    });
  });

  it('a new direction clears the time, whose meaning changes (arrive by, leave at)', () => {
    const form = filled();
    expect(findFormReducer(form, { type: 'direction', direction: 'from_campus' })).toEqual({
      ...form,
      direction: 'from_campus',
      time: null,
    });
  });

  it('the same direction again keeps the time', () => {
    const form = filled();
    expect(findFormReducer(form, { type: 'direction', direction: 'to_campus' })).toBe(form);
  });

  it('sets the point, the day and the time', () => {
    const form = initialFindForm(NOW, 'id-CXA');
    const next = [
      { type: 'place', place: PLACE },
      { type: 'day', day: '2026-10-14' },
      { type: 'time', time: '08:10' },
    ] as const;
    expect(next.reduce(findFormReducer, form)).toEqual({
      ...form,
      place: PLACE,
      day: '2026-10-14',
      time: '08:10',
    });
  });
});

describe('the pre-filled pickup (05 M22 Accept: the last used point prefills)', () => {
  it('sets the point when there is none yet, keeping everything else', () => {
    const form = initialFindForm(NOW, 'id-CXA');
    expect(findFormReducer(form, { type: 'prefill', place: PLACE })).toEqual({
      ...form,
      place: PLACE,
    });
  });

  it('never replaces a point the member already chose', () => {
    const form = filled();
    const other = { label: 'Kaslik exit', lat: 33.98, lng: 35.62 };
    expect(findFormReducer(form, { type: 'prefill', place: other })).toBe(form);
  });
});

describe('canSearch (05 M22 Accept)', () => {
  it('is true with a campus, a point, a day and a time', () => {
    expect(canSearch(filled())).toBe(true);
  });

  it.each([
    ['no campus', { campusId: null }],
    ['no point', { place: null }],
    ['no time', { time: null }],
  ] as const)('is false with %s', (_case, patch) => {
    expect(canSearch(filled(patch))).toBe(false);
  });
});

// 05 M22 (S0-90): one "Every week" switch on the chosen day, off until the member turns it on.
describe('the weekly choice', () => {
  it('is set and cleared by the switch, and a new day, campus or direction keeps it', () => {
    const on = findFormReducer(filled(), { type: 'weekly', weekly: true });
    expect(on.weekly).toBe(true);
    expect(findFormReducer(on, { type: 'day', day: '2026-10-14' }).weekly).toBe(true);
    expect(findFormReducer(on, { type: 'campus', campusId: 'id-CXB' }).weekly).toBe(true);
    expect(findFormReducer(on, { type: 'direction', direction: 'from_campus' }).weekly).toBe(true);
    expect(findFormReducer(on, { type: 'weekly', weekly: false }).weekly).toBe(false);
  });
});
