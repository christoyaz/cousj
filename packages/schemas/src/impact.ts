// get_impact_summary() and set_commute_counterfactual(p_answer) (20261225349500_b72_impact_mine.sql; 04 §8,
// 05 M15b): the member's own figures, null where there is none (never zero), and the answer to "Without
// CoUSJ, how would you usually make this trip?". `community` is USJ's totals of the semester (20261225349600), of
// the same shape, null while there are none.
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
  community: MyImpact | null;
  counterfactual: CommuteCounterfactual | null;
}

const count = z.number().int().nonnegative();
const answer = z.enum(COMMUTE_COUNTERFACTUALS);

const figures = z
  .object({
    rides: count,
    on_board_m: count,
    co2_g: count,
    litres_ml: count,
    money_minor: count.nullable(),
  })
  .nullable();

function read(row: z.infer<typeof figures>): MyImpact | null {
  return row === null
    ? null
    : {
        rides: row.rides,
        onBoardM: row.on_board_m,
        co2G: row.co2_g,
        litresMl: row.litres_ml,
        moneyMinor: row.money_minor,
      };
}

const summary = z.object({
  mine: figures,
  community: figures,
  counterfactual: answer.nullable(),
});

export function parseImpactSummary(data: unknown): ImpactSummary | null {
  const parsed = summary.safeParse(data);
  if (!parsed.success) return null;
  const { mine, community, counterfactual } = parsed.data;
  return { mine: read(mine), community: read(community), counterfactual };
}

export function parseCounterfactualSaved(data: unknown): CommuteCounterfactual | null {
  const parsed = z.object({ counterfactual: answer }).safeParse(data);
  return parsed.success ? parsed.data.counterfactual : null;
}
