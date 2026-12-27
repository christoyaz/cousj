// The console's cost-share rules reads and publishes (B69; 06 §9.12). The keys are the server's own (snake_case); a
// malformed answer is null.
import { z } from 'zod';

const peakWindow = z.object({
  days: z.array(z.number().int()),
  start: z.string(),
  end: z.string(),
});

const rules = {
  driver_weight: z.number(),
  min_seat_minor: z.number().int(),
  rounding_step_minor: z.number().int(),
  peak_factor: z.number(),
  peak_windows: z.array(peakWindow),
  rw_factor_epa: z.number(),
  rw_factor_wltp: z.number(),
  rw_factor_nedc: z.number(),
  full_cost_usd_per_km: z.number(),
  full_cost_source: z.string(),
  frozen_fuel_price_id: z.number().int().nullable(),
};

const version = z.object({
  ...rules,
  version: z.number().int(),
  effective_from: z.iso.datetime({ offset: true }),
  created_by_name: z.string().nullable(),
  reason: z.string(),
  created_at: z.iso.datetime({ offset: true }),
});

const pricingRules = z.object({ current: version, history: z.array(version) });
const published = z.object({ version: z.number().int() });

/** What the form holds, and what a publish sends: exactly these keys. */
export type PricingRulesBody = z.infer<z.ZodObject<typeof rules>>;
export type PricingRules = z.infer<typeof pricingRules>;
export type RulesPublished = z.infer<typeof published>;

const parser =
  <T>(schema: z.ZodType<T>) =>
  (answer: unknown): T | null => {
    const parsed = schema.safeParse(answer);
    return parsed.success ? parsed.data : null;
  };

export const parsePricingRules = parser(pricingRules);
export const parseRulesPublished = parser(published);
