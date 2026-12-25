// How a car reads on screen (05 M46, M19; review-log X1-1). A car picked by category has no make ("Other").
import { VEHICLE_PLATE } from '@cousj/api-client';

export const MAX_CARS = 3;

export function carName(car: { make: string; model: string }, category?: string): string {
  return car.make === 'Other' ? (category ?? car.model) : `${car.make} ${car.model}`;
}

/** As the server stores it: no spaces, upper case. Null when it is not one letter and up to six digits. */
export function cleanPlate(text: string): string | null {
  const plate = text.replace(/\s/gu, '').toUpperCase();
  return VEHICLE_PLATE.test(plate) ? plate : null;
}

/** "B 123456". */
export function formatPlate(plate: string): string {
  return `${plate.slice(0, 1)} ${plate.slice(1)}`;
}
