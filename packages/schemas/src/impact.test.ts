// get_impact_summary() and set_commute_counterfactual() (20261223280000_b72_impact_mine.sql; 04 §8, 05 M15b).
// A figure that does not exist is null, never zero. Fictitious figures.
import { describe, expect, it } from 'vitest';
import { parseCounterfactualSaved, parseImpactSummary } from '../index.ts';

const mine = { rides: 3, on_board_m: 41_500, co2_g: 7_300, litres_ml: 3_100, money_minor: null };
const summary = { mine, community: null, counterfactual: 'not_answered' };

describe('parseImpactSummary', () => {
  it("reads the member's own figures and the commute answer", () => {
    expect(parseImpactSummary(summary)).toEqual({
      mine: { rides: 3, onBoardM: 41_500, co2G: 7_300, litresMl: 3_100, moneyMinor: null },
      counterfactual: 'not_answered',
    });
  });

  it('keeps a money figure when there is one', () => {
    const parsed = parseImpactSummary({ ...summary, mine: { ...mine, money_minor: 1_480 } });
    expect(parsed?.mine?.moneyMinor).toBe(1_480);
  });

  it('keeps no figures and no answer as null, never zeros', () => {
    expect(parseImpactSummary({ mine: null, community: null, counterfactual: null })).toEqual({
      mine: null,
      counterfactual: null,
    });
  });

  it('drops the community block, which no build shows yet', () => {
    const parsed = parseImpactSummary({ ...summary, community: { rides: 9 } });
    expect(parsed).not.toHaveProperty('community');
  });

  it.each([
    ['not an object', 'x'],
    ['no mine', { community: null, counterfactual: null }],
    ['a negative figure', { ...summary, mine: { ...mine, co2_g: -1 } }],
    ['a figure as text', { ...summary, mine: { ...mine, on_board_m: '41500' } }],
    ['a figure that is missing', { ...summary, mine: { ...mine, litres_ml: undefined } }],
    ['an unknown answer', { ...summary, counterfactual: 'rocket' }],
  ])('refuses %s', (_name, answer) => {
    expect(parseImpactSummary(answer)).toBeNull();
  });
});

describe('parseCounterfactualSaved', () => {
  it('reads the saved answer', () => {
    expect(parseCounterfactualSaved({ counterfactual: 'drive_alone' })).toBe('drive_alone');
  });

  it('refuses anything else', () => {
    expect(parseCounterfactualSaved({ counterfactual: null })).toBeNull();
    expect(parseCounterfactualSaved({})).toBeNull();
  });
});
