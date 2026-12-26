// get_impact_summary() and set_commute_counterfactual(p_answer) (20261225349500_b72_impact_mine.sql; 04 §8,
// 05 M15b): the member's own figures, null where there is none (never zero), and the answer to "Without
// CoUSJ, how would you usually make this trip?". `community` (USJ's totals, 20261225349600) is dropped here:
// the page does not show them yet, so their shape is read with the block that does (05 M15b).
import { z } from 'zod';

/** The server's enum commute_counterfactual (04 §8.1), in the page's order. */
export const COMMUTE_COUNTERFACTUALS = [
  'drive_alone',
  'dropped_off',
  'bus_taxi_service',
  'walk_other',
  'not_answered',
] as const;

export type CommuteCounterfactual = (typeof COMMUTE_COUNTERFACTUALS)[number];

export interface MyImpact {
  rides: number;
  onBoardM: number;
  co2G: number;
  litresMl: number;
  /** Minor units; null while any ride has no price. */
  moneyMinor: number | null;
}

export interface ImpactSummary {
  mine: MyImpact | null;
  counterfactual: CommuteCounterfactual | null;
}

const count = z.number().int().nonnegative();
const answer = z.enum(COMMUTE_COUNTERFACTUALS);

const summary = z.object({
  mine: z
    .object({
      rides: count,
      on_board_m: count,
      co2_g: count,
      litres_ml: count,
      money_minor: count.nullable(),
    })
    .nullable(),
  counterfactual: answer.nullable(),
});

export function parseImpactSummary(data: unknown): ImpactSummary | null {
  const parsed = summary.safeParse(data);
  if (!parsed.success) return null;
  const { mine, counterfactual } = parsed.data;
  return {
    mine:
      mine === null
        ? null
        : {
            rides: mine.rides,
            onBoardM: mine.on_board_m,
            co2G: mine.co2_g,
            litresMl: mine.litres_ml,
            moneyMinor: mine.money_minor,
          },
    counterfactual,
  };
}

export function parseCounterfactualSaved(data: unknown): CommuteCounterfactual | null {
  const parsed = z.object({ counterfactual: answer }).safeParse(data);
  return parsed.success ? parsed.data.counterfactual : null;
}
