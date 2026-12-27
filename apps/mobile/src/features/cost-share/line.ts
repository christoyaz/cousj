// One amount as a line of words (x3-pricing-impact §4.2). The amount is the server's; nothing is worked out here.
import type { TripPrice } from '@cousj/api-client';
import type { TFunction } from 'i18next';
import { lbp, usd } from './amount';

export function costLine(
  t: TFunction,
  price: TripPrice,
  {
    ask = false,
    canDrop = true,
  }: {
    /** M27, before the seat is asked for: the amount is the most this rider would pay. */
    ask?: boolean;
    /** False once nobody else can join, so the amount will not fall. */
    canDrop?: boolean;
  } = {},
): string {
  if (price.state === 'free') return t('costShare.free');
  // A settled amount stands even if it can no longer be worked out.
  if (price.state === 'unavailable' && price.perSeatMinor === 0) return t('costShare.unavailable');
  const open = price.finalMinor === null;
  const locked = open && !ask ? price.lockedMinor : null;
  // A pending request never costs more than what it showed, though the quote can rise meanwhile.
  const shown = locked === null ? price.perSeatMinor : Math.min(price.perSeatMinor, locked);
  if (shown === 0 && locked !== null) return t('costShare.free');
  const amount = usd(shown);
  const parts = [ask ? t('costShare.ask', { amount }) : t('costShare.usd', { amount })];
  if (!ask && open && canDrop) parts.push(t('costShare.drops'));
  // The pounds are the server's, for its own amount only.
  if (price.perSeatLbp !== null && shown === price.perSeatMinor) {
    parts.push(t('costShare.aboutLbp', { amount: lbp(price.perSeatLbp) }));
  }
  if (locked !== null && locked > shown) {
    parts.push(t('costShare.atMost', { amount: usd(locked) }));
  }
  return parts.join(' · ');
}

/** The amount a rider is held to (Trips, x3 §4.2): the final one, or the most the lock lets them pay. Null with
 * neither, as on a request not yet accepted. */
export function lockedLine(t: TFunction, price: TripPrice): string | null {
  if (price.finalMinor !== null) return costLine(t, price, { canDrop: false });
  if (price.lockedMinor === null) return null;
  const amount = Math.min(price.perSeatMinor, price.lockedMinor);
  if (price.state === 'unavailable' && amount === 0) return t('costShare.unavailable');
  return amount === 0 ? t('costShare.free') : t('costShare.atMost', { amount: usd(amount) });
}
