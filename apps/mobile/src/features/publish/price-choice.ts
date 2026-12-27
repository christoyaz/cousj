// The driver's cost share choice on M19 (05 M19 "Price sheet"; x3-pricing-impact §3.3). The server checks every rule
// (04 §7.9); these keep the sheet from sending what it would refuse, and say what the choice comes to.
import type { PriceChoice, SeatShare } from '@cousj/api-client';
import type { FeatureState } from '../../lib/feature-flags';

/** The server's smallest seat and default rounding step, in US cents (pricing settings). */
const MIN_MINOR = 100;
const STEP_MINOR = 5;

/** A lower amount can be chosen only where one exists between the minimum and the suggestion. */
export const canLower = (suggestedMinor: number): boolean => suggestedMinor > MIN_MINOR;

/** The field's text in US cents; null unless it is an amount from US$1.00 to the suggestion, in 5 cent steps. */
export function parseAmount(text: string, suggestedMinor: number): number | null {
  const match = /^(\d{1,4})(?:[.,](\d{1,2}))?$/u.exec(text.trim());
  if (match === null) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || '0');
  return minor >= MIN_MINOR && minor <= suggestedMinor && minor % STEP_MINOR === 0 ? minor : null;
}

/** The suggestion as the choice changes it: what the row and the review say. */
export function chosenShare(share: SeatShare, price: PriceChoice | null | undefined): SeatShare {
  if (price == null || share.state !== 'priced') return share;
  if (price.mode === 'free') return { state: 'free', perSeatMinor: 0, perSeatLbp: 0 };
  return price.capMinor < share.perSeatMinor
    ? { state: 'priced', perSeatMinor: price.capMinor, perSeatLbp: null }
    : share;
}

/**
 * What the publish sends. Nothing while cost sharing is known to be off, since the server refuses a choice then.
 * With it on, a driver known to have no car rides free: the server refuses a shared cost without one.
 */
export function publishChoice(
  price: PriceChoice | null | undefined,
  pricing: FeatureState,
  noCar: boolean,
): PriceChoice | null {
  if (pricing === 'off') return null;
  return noCar && pricing === 'on' ? { mode: 'free' } : (price ?? null);
}
