// The text the OS share sheet gets (05 M50): short sentences, no role, no Verified mark, no link. A passenger's
// names the driver; a driver's lists the passengers (S0-34). The trip's car follows, when the card has one (X1).
import type { ShareCard } from '@cousj/schemas';
import type { TFunction } from 'i18next';
import { formatTime } from '../../lib/time';
// Not the vehicles index: it reaches this feature again through its screens, and the cycle leaves it half loaded.
import { carName, formatPlate } from '../vehicles/car';
import { CATEGORY_KEYS, COLOUR_KEYS } from '../vehicles/keys';

/** "Car: Grey Toyota Yaris, plate B 123456.", or null without a car. */
function carText(car: ShareCard['car'], t: TFunction): string | null {
  if (car === null) return null;
  const line = t('vehicles.trip.car', {
    colour: t(COLOUR_KEYS[car.colour]),
    car: carName(car, t(CATEGORY_KEYS[car.category])),
  });
  return car.plate === null
    ? t('emergency.text.carNoPlate', { car: line })
    : t('emergency.text.car', { car: line, plate: formatPlate(car.plate) });
}

export function shareText(card: ShareCard, t: TFunction): string {
  const toCampus = card.direction === 'to_campus';
  const campus = card.campusShortName;
  const parts: string[] = [t('emergency.text.intro')];
  const car = carText(card.car, t);
  if (card.relation === 'passenger') {
    if (card.driverName !== null) parts.push(t('emergency.text.driver', { name: card.driverName }));
    if (car !== null) parts.push(car);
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
    if (car !== null) parts.push(car);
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
