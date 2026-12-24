import { describe, expect, it } from 'vitest';
import { parseEtaLegs } from './eta-legs.ts';

const answer = {
  legs_s: [300, 420.5],
  seqs: [2, null],
  kinds: ['pickup', 'campus'],
  tod_factor: 1.1,
  dwell_s: 60,
};

describe('parseEtaLegs (eta-live)', () => {
  it('reads one leg per stop, the factor and the dwell', () => {
    expect(parseEtaLegs(answer)).toEqual({
      legs: [
        { seq: 2, kind: 'pickup', durationS: 300 },
        { seq: null, kind: 'campus', durationS: 420.5 },
      ],
      todFactor: 1.1,
      dwellS: 60,
    });
    expect(parseEtaLegs({ ...answer, legs_s: [], seqs: [], kinds: [] })?.legs).toEqual([]);
  });

  it('refuses lists of different lengths, a negative time or an unknown kind', () => {
    for (const bad of [
      null,
      { ...answer, seqs: [2] },
      { ...answer, kinds: ['pickup'] },
      { ...answer, legs_s: [-1, 2] },
      { ...answer, kinds: ['pickup', 'home'] },
      { ...answer, tod_factor: 0 },
      { ...answer, dwell_s: -1 },
    ]) {
      expect(parseEtaLegs(bad)).toBeNull();
    }
  });
});
