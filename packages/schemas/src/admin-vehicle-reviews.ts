// admin_list_vehicle_reviews() and admin_decide_vehicle_review() answers (B59; 06 §9.13). Only what is parsed here
// is shown: zod drops every other key, so no plate can reach the page. Category stays text, so a category added
// later draws a label rather than failing the page.
import { z } from 'zod';

const review = z.object({
  vehicle_id: z.uuid(),
  vehicle_model_id: z.number().int(),
  owner: z.object({ user_id: z.uuid(), display_name: z.string() }),
  make: z.string(),
  model: z.string(),
  variant: z.string().nullable(),
  category: z.string(),
  year: z.number().int(),
  l_per_100km: z.number().nullable(),
  kwh_per_100km: z.number().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});

export type VehicleReview = z.infer<typeof review>;

const list = z.array(review);
const decision = z.object({ vehicle_id: z.uuid(), review_status: z.string() });

export function parseVehicleReviews(answer: unknown): VehicleReview[] | null {
  const parsed = list.safeParse(answer);
  return parsed.success ? parsed.data : null;
}

export function parseVehicleReviewDecision(answer: unknown) {
  const parsed = decision.safeParse(answer);
  return parsed.success ? parsed.data : null;
}

const defaults = z.array(z.object({ category: z.string(), l_per_100km: z.number().nullable() }));

/** The litres of each category's default model, by category; an electric one has none. */
export function parseCategoryLitres(answer: unknown): Record<string, number> | null {
  const parsed = defaults.safeParse(answer);
  if (!parsed.success) return null;
  return Object.fromEntries(
    parsed.data.flatMap((row) =>
      row.l_per_100km === null ? [] : [[row.category, row.l_per_100km] as const],
    ),
  );
}
