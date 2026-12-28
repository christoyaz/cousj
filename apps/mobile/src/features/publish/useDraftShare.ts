// One seat's cost share for the draft, as M19 and M20 show it (x3-pricing-impact §4.2): the draft's quote, car and
// the departure the publish sends. Nothing while cost sharing is off, the read fails or the car is not yet known.
import type { SeatPreview } from '@cousj/api-client';
import { useState } from 'react';
import { useSeatPreview } from '../cost-share';
import type { useMyVehicles } from '../vehicles';
import { repeatFirstDay, type PublishForm } from './form';
import { DEFAULT_PUBLISH_RULES } from './publish-server';
import type { usePublishDraft } from './PublishDraftProvider';
import { beirutInstant } from './when';

export function useDraftShare(
  form: PublishForm,
  quote: ReturnType<typeof usePublishDraft>['quote'],
  myCars: ReturnType<typeof useMyVehicles>['state'],
  now: Date,
): SeatPreview | null {
  // Held while Publish asks a new quote, as the route is: the same trip is not read again meanwhile.
  const [heldQuote, setHeldQuote] = useState<string | null>(null);
  if (quote.status === 'ready' && quote.quote.quoteId !== heldQuote) {
    setHeldQuote(quote.quote.quoteId);
  }
  // With no car the answer reads as not available, so nothing is asked while a car may still be taken: whatever
  // the flag says, until the cars are read and hold no default, or the extra is off.
  const carUnknown =
    (form.vehicleId ?? null) === null &&
    (myCars.status === 'loading' ||
      myCars.status === 'error' ||
      (myCars.status === 'ready' && myCars.cars.some((c) => c.isDefault)));
  // A series' first departure.
  const departureAt =
    heldQuote === null || form.leaveAt === null
      ? null
      : beirutInstant(repeatFirstDay(form, now, DEFAULT_PUBLISH_RULES), form.leaveAt).toISOString();
  const car =
    myCars.status === 'ready' ? myCars.cars.find(({ id }) => id === form.vehicleId) : undefined;
  const share = useSeatPreview(
    carUnknown ? null : heldQuote,
    form.vehicleId ?? null,
    departureAt,
    car === undefined ? '' : `${String(car.vehicleModelId)}:${String(car.modelYear)}`,
  );
  // An answer read for "no car" no longer holds once a car may be on its way, as after "Add a car".
  return carUnknown ? null : share;
}
