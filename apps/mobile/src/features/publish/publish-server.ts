// What the publish pages send to the server (05 M16 to M20; 03 §4.2, §4.3; B28 part 2b): the settings the
// phone checks the times with, the publish_trip input built from the draft, and the quote's port. The phone
// cannot read `trip.publish_min_lead`, `trip.local_time_window` or `trip.max_promise_span` (their visibility is
// `staff`, 02 §5.3), so it mirrors their defaults and the server checks again (decisions log, B28 part 3).
// The quote's port is B15's `quotePublish` (trip-quote, mode `publish`) through the app's one Supabase client, under
// the caller's abort signal: it sends the campus, the direction, the point and the departure, never a price
// (extra 3). The server needs a departure, so before one is chosen no call is made and the answer is
// `invalid_input` (the drive time stays hidden); a refusal or a fault passes through unchanged.
import {
  quotePublish,
  type PublishSeriesInput,
  type PublishTripInput,
  type RpcResult,
} from '@cousj/api-client';
import { getSupabase } from '../../lib/supabase';
import { LOCAL_TIME_WINDOW, type PublishRules } from './draft';
import type { PublishForm } from './form';
import type { PublishQuote, PublishQuoter } from './quote';
import { beirutInstant, isoWeekday } from './when';

/** 03 §1.6's defaults of the publish settings. */
export const DEFAULT_PUBLISH_RULES: PublishRules = {
  minLeadMinutes: 30,
  localTimeWindow: LOCAL_TIME_WINDOW,
  maxPromiseSpanHours: 3,
  publishHorizonDays: 7,
};

const NO_DEPARTURE: RpcResult<PublishQuote> = {
  data: null,
  error: { code: 'invalid_input', params: {}, hint: null },
};

/** The quote's port: B15's quotePublish for the request, mapped to what M16 to M20 need. */
export const publishQuoter: PublishQuoter = async (request, signal) => {
  const { departureAt } = request;
  if (departureAt === null) return NO_DEPARTURE;
  const result = await quotePublish(
    getSupabase(),
    { campusId: request.campusId, direction: request.direction, point: request.point, departureAt },
    signal,
  );
  if (result.error !== null) return result;
  const { quoteId, durationS, expiresAt, route } = result.data;
  return { data: { quoteId, durationS, expiresAt, route }, error: null };
};

/** publish_trip's input for a complete one-off draft, with the quote and the key; null while a part is missing. */
export function tripInput(
  form: PublishForm,
  quoteId: string,
  clientRequestId: string,
): PublishTripInput | null {
  const { campusId, place, leaveAt, arriveBy, direction, day } = form;
  if (form.repeat || campusId === null || place === null || leaveAt === null) return null;
  const toCampus = direction === 'to_campus';
  if (toCampus && arriveBy === null) return null;
  return {
    direction,
    campusId,
    pin: { lat: place.lat, lng: place.lng, label: place.label },
    departureAt: beirutInstant(day, leaveAt),
    latestArrivalAt: toCampus && arriveBy !== null ? beirutInstant(day, arriveBy) : null,
    seats: form.seats,
    routeQuoteId: quoteId,
    ...(form.vehicleId ? { vehicleId: form.vehicleId } : {}),
    ...(form.price ? { priceChoice: form.price } : {}),
    clientRequestId,
  };
}

/**
 * publish_trip's input for a complete weekly draft (S0-101: one weekday, the day's): the weekday, the two local
 * times and the first date, never an instant or a date list, since the server makes the dates. The quote is the
 * draft's, for the first day at the same time of day, which is what the server checks it against (03 §4.2 step 3).
 * Null for a one-off draft, or while a part is missing.
 */
export function seriesInput(
  form: PublishForm,
  quoteId: string,
  clientRequestId: string,
): PublishSeriesInput | null {
  const { campusId, place, leaveAt, arriveBy, direction, day } = form;
  if (!form.repeat || campusId === null || place === null || leaveAt === null) return null;
  const toCampus = direction === 'to_campus';
  if (toCampus && arriveBy === null) return null;
  return {
    direction,
    campusId,
    pin: { lat: place.lat, lng: place.lng, label: place.label },
    seats: form.seats,
    routeQuoteId: quoteId,
    ...(form.vehicleId ? { vehicleId: form.vehicleId } : {}),
    ...(form.price ? { priceChoice: form.price } : {}),
    clientRequestId,
    repeat: {
      weekdays: [isoWeekday(day)],
      localDepartureTime: leaveAt,
      localLatestArrivalTime: toCampus ? arriveBy : null,
      startsOn: day,
    },
  };
}
