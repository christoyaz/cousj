// The text the OS share sheet gets (05 M50): short sentences, no role, no Verified mark, no link. A passenger's
// names the driver; a driver's lists the passengers (S0-34). The car joins it with X1.
import type { ShareCard } from '@cousj/schemas';
import type { TFunction } from 'i18next';
import { formatTime } from '../../lib/time';

export function shareText(card: ShareCard, t: TFunction): string {
  const toCampus = card.direction === 'to_campus';
  const campus = card.campusShortName;
  const parts: string[] = [t('emergency.text.intro')];
  if (card.relation === 'passenger') {
    if (card.driverName !== null) parts.push(t('emergency.text.driver', { name: card.driverName }));
    const time = formatTime(card.pickupAt);
    if (toCampus) {
      parts.push(t('emergency.text.pickup', { place: card.pickupLabel, time }));
    } else {
      parts.push(t('emergency.text.leavingCampus', { campus, time }));
      if (card.dropoffLabel !== null) {
        parts.push(t('emergency.text.dropoff', { place: card.dropoffLabel }));
      }
    }
  } else {
    parts.push(t('emergency.text.driving'));
    if (card.passengerNames.length > 0) {
      parts.push(t('emergency.text.passengers', { names: card.passengerNames.join(', ') }));
    }
    const time = formatTime(card.departureAt);
    if (toCampus) {
      parts.push(t('emergency.text.leaving', { place: card.areaLabel, time }));
    } else {
      parts.push(t('emergency.text.leavingCampus', { campus, time }));
      parts.push(t('emergency.text.going', { place: card.areaLabel }));
    }
  }
  if (toCampus && card.latestArrivalAt !== null) {
    parts.push(t('emergency.text.arriving', { campus, time: formatTime(card.latestArrivalAt) }));
  }
  parts.push(t('emergency.text.ref', { ref: card.ref }));
  return parts.join(' ');
}
