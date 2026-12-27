// The console's electricity and exchange rate reads and entries (B69; 06 §9.12). The keys are the server's own
// (snake_case); a malformed answer is null. Tier and status stay text, so the page words an unknown value generically.
import { z } from 'zod';

const entry = {
  id: z.number().int(),
  source_url: z.string(),
  status: z.string(),
  decided_by_name: z.string().nullable(),
  reason: z.string().nullable(),
  created_at: z.iso.datetime({ offset: true }),
};

const electricityPrices = z.object({
  rows: z.array(
    z.object({
      ...entry,
      tier: z.string(),
      period_month: z.iso.date(),
      price_lbp_per_kwh: z.number().int(),
    }),
  ),
});

const fxRates = z.object({
  rows: z.array(z.object({ ...entry, rate_lbp_per_usd: z.number(), effective_on: z.iso.date() })),
});

const recorded = z.object({ id: z.number().int() });

export type ElectricityPrices = z.infer<typeof electricityPrices>;
export type FxRates = z.infer<typeof fxRates>;
export type RateRecorded = z.infer<typeof recorded>;

const parser =
  <T>(schema: z.ZodType<T>) =>
  (answer: unknown): T | null => {
    const parsed = schema.safeParse(answer);
    return parsed.success ? parsed.data : null;
  };

export const parseElectricityPrices = parser(electricityPrices);
export const parseFxRates = parser(fxRates);
export const parseRateRecorded = parser(recorded);
