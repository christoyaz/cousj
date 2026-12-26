// admin_list_fuel_prices() and the decision on a held table (B69; 06 §9.12), for the console's fuel price page. The
// keys are the server's own (snake_case); a malformed answer is null (a fault, never a half-drawn page). Grade,
// source, status and notes stay text, so the page labels a value this build does not know generically.
import { z } from 'zod';

const instant = z.iso.datetime({ offset: true });

const fuelRow = z.object({
  id: z.number().int(),
  grade: z.string(),
  price_lbp_per_20l: z.number().int(),
  effective_on: z.iso.date(),
  decision_no: z.string().nullable(),
  source: z.string(),
  source_url: z.string(),
  notes: z.array(z.string()),
  status: z.string(),
  decided_by_name: z.string().nullable(),
  decided_at: instant.nullable(),
  reason: z.string().nullable(),
  fetched_at: instant,
  change_pct: z.number().nullable(),
});

const fuelPrices = z.object({
  held: z.array(fuelRow),
  rows: z.array(fuelRow),
  next_before: z.iso.date().nullable(),
  health: z.object({
    last_good_at: instant.nullable(),
    last_failure_at: instant.nullable(),
    last_failure: z.string().nullable(),
    stale: z.boolean(),
  }),
});

const fuelDecision = z.object({ ids: z.array(z.number().int()), status: z.string() });

export type FuelRow = z.infer<typeof fuelRow>;
export type FuelPrices = z.infer<typeof fuelPrices>;
export type FuelDecision = z.infer<typeof fuelDecision>;

export function parseAdminFuelPrices(answer: unknown): FuelPrices | null {
  const parsed = fuelPrices.safeParse(answer);
  return parsed.success ? parsed.data : null;
}

export function parseFuelDecision(answer: unknown): FuelDecision | null {
  const parsed = fuelDecision.safeParse(answer);
  return parsed.success ? parsed.data : null;
}
