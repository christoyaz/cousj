// Two reads of B26 (02 §7.1; 05 M35, M44): another member's card and the faculty list. BUILD-STEPS B26's
// Done-when: the person-card DTO carries the mark only as the boolean `verified`, never a date, reason or event,
// and no card carries a role or the `badge`. Each answer is parsed before use: a malformed one is null.
import { describe, expect, it } from 'vitest';
import { FACULTY_KINDS, parseFaculties, parsePersonCard } from './profile-reads.ts';

const memberId = '5b000000-0000-4000-8000-000000000001';
const campusId = '0d000000-0000-4000-8000-000000000001';

// The shape the migration builds (20261128120000_b26_profile.sql), with a fictitious persona and faculty.
const card = {
  id: memberId,
  first_name: 'Maya',
  last_name: 'Khoury',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  is_demo: false,
};

const parsedCard = {
  id: memberId,
  firstName: 'Maya',
  lastName: 'Khoury',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  isDemo: false,
};

const faculty = { code: 'FTEST', name: 'Faculty of Testing', kind: 'faculty', campus_id: campusId };

describe('parsePersonCard', () => {
  it('reads the id, the full name, the mark, the faculty and the demo flag', () => {
    expect(parsePersonCard(card)).toEqual(parsedCard);
    expect(parsePersonCard({ ...card, verified: false, is_demo: true })).toEqual({
      ...parsedCard,
      verified: false,
      isDemo: true,
    });
  });

  it('reads a member who added no faculty as a null faculty', () => {
    expect(parsePersonCard({ ...card, faculty: null })).toEqual({ ...parsedCard, faculty: null });
  });

  it('keeps nothing beyond the card: no e-mail, campus, role, badge or date about the mark', () => {
    const extra = {
      ...card,
      email: 'maya.khoury@student.cousj.test',
      home_campus_id: campusId,
      badge: 'student',
      role: 'student',
      verified_at: '2026-11-20T08:00:00+00:00',
      faculty: { ...card.faculty, kind: 'faculty', campus_id: campusId },
    };
    const parsed = parsePersonCard(extra);
    expect(parsed).toEqual(parsedCard);
    expect(Object.keys(parsed ?? {}).sort()).toEqual([
      'faculty',
      'firstName',
      'id',
      'isDemo',
      'lastName',
      'verified',
    ]);
    expect(Object.keys(parsed?.faculty ?? {}).sort()).toEqual(['code', 'name']);
    for (const leaked of ['maya.khoury', 'student', '2026-11-20', campusId]) {
      expect(JSON.stringify(parsed)).not.toContain(leaked);
    }
  });

  it('refuses a mark that is not a boolean: a date, a string, a number or null', () => {
    for (const verified of ['2026-11-20T08:00:00+00:00', 'true', 1, null, undefined]) {
      expect(parsePersonCard({ ...card, verified })).toBeNull();
    }
  });

  it('refuses a bad id, an empty name, a malformed faculty or a missing demo flag', () => {
    expect(parsePersonCard({ ...card, id: 'U-ACC' })).toBeNull();
    expect(parsePersonCard({ ...card, first_name: '' })).toBeNull();
    expect(parsePersonCard({ ...card, last_name: null })).toBeNull();
    expect(parsePersonCard({ ...card, faculty: { code: 'ftest', name: 'x' } })).toBeNull();
    expect(parsePersonCard({ ...card, faculty: { code: 'FTEST', name: '' } })).toBeNull();
    expect(parsePersonCard({ ...card, faculty: 'FTEST' })).toBeNull();
    const partial: Record<string, unknown> = { ...card };
    delete partial['is_demo'];
    expect(parsePersonCard(partial)).toBeNull();
  });

  it('refuses what is not an object', () => {
    for (const value of [null, undefined, [], 'Maya', 1]) {
      expect(parsePersonCard(value)).toBeNull();
    }
  });
});

describe('FACULTY_KINDS', () => {
  it('lists the faculty_kind enum, in its order', () => {
    expect(FACULTY_KINDS).toEqual(['faculty', 'school', 'institute', 'service']);
  });
});

describe('parseFaculties', () => {
  it('reads each row in the order sent, with its campus or none', () => {
    // Out of code and name order on purpose: a parser that re-sorts would fail here.
    expect(
      parseFaculties([
        { code: 'PSG_IT', name: 'IT service', kind: 'service', campus_id: null },
        faculty,
      ]),
    ).toEqual([
      { code: 'PSG_IT', name: 'IT service', kind: 'service', campusId: null },
      { code: 'FTEST', name: 'Faculty of Testing', kind: 'faculty', campusId },
    ]);
    for (const kind of FACULTY_KINDS) {
      expect(parseFaculties([{ ...faculty, kind }])?.[0]?.kind).toBe(kind);
    }
  });

  it('reads an empty list as []', () => {
    expect(parseFaculties([])).toEqual([]);
  });

  it('keeps only the code, name, kind and campus of a row', () => {
    expect(parseFaculties([{ ...faculty, active: true, sort: 3 }])).toEqual([
      { code: 'FTEST', name: 'Faculty of Testing', kind: 'faculty', campusId },
    ]);
  });

  it('refuses the whole list when one row is malformed', () => {
    for (const row of [
      { ...faculty, code: 'F' },
      { ...faculty, code: 'faculty.x' },
      { ...faculty, name: '' },
      { ...faculty, kind: 'department' },
      { ...faculty, campus_id: 'CST' },
      null,
    ]) {
      expect(parseFaculties([faculty, row])).toBeNull();
    }
  });

  it('refuses what is not a list', () => {
    for (const value of [null, undefined, {}, faculty, 'FTEST']) {
      expect(parseFaculties(value)).toBeNull();
    }
  });
});

// B76 (X4): with features.ratings on, the card also carries the counts and the grouped average.
describe('parsePersonCard: ratings and reliability', () => {
  const card = {
    id: '5b000000-0000-4000-8000-000000000001',
    first_name: 'Karim',
    last_name: 'Haddad',
    verified: true,
    faculty: null,
    is_demo: false,
  };
  const reliability = { late_cancellations: 1, no_shows: 0, late_arrivals: 2 };

  it('leaves both out when the server sends neither (the extra is off)', () => {
    const parsed = parsePersonCard(card);
    expect(parsed).not.toHaveProperty('reliability');
    expect(parsed).not.toHaveProperty('rating');
  });

  it('reads the counts and the average', () => {
    expect(
      parsePersonCard({ ...card, reliability, rating: { average: 4.67, count: 6 } }),
    ).toMatchObject({
      reliability: { lateCancellations: 1, noShows: 0, lateArrivals: 2 },
      rating: { average: 4.67, count: 6 },
    });
  });

  it('reads a null average as none yet', () => {
    expect(parsePersonCard({ ...card, reliability, rating: null })).toMatchObject({ rating: null });
  });

  it('refuses counts that are no counts and an average out of range', () => {
    expect(parsePersonCard({ ...card, reliability: { ...reliability, no_shows: -1 } })).toBeNull();
    expect(parsePersonCard({ ...card, rating: { average: 6, count: 3 } })).toBeNull();
  });
});
