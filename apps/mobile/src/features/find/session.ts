// The find feature's memory between its pages (05 M22 → M23 → M26; B30, B31): the search M22 asked, which M23
// reads, and the rows M23 showed, which M26 and M35 read for a trip the member has not asked to join yet (get_trip
// answers not_found to a prospect, and search_trips sends no driver id: 03 §4.4 as built, "M35 opens from the
// cached row by the trip id"). It is personal data (the pin) and other members' names: kept in memory only, never
// stored or logged, replaced by each new search, and dropped when the member signs out or another account signs in
// (review, Tue 15 Dec 2026), so another member on the same phone never reads it. The direction M22 last chose is
// kept the same way (05 M22: "remembered for the session"; 07.5: a session-scoped choice, memory only).
import type { SearchTrip, SearchTripsQuery } from '@cousj/api-client';
import { getSupabase } from '../../lib/supabase';
import type { FindPlace } from './form';

/** One search, as M22 asked it. */
export interface FindSearch {
  query: SearchTripsQuery;
  /** The searched campus, from the campuses table. */
  campus: { shortName: string; code: string };
  /** The pickup or drop-off point, with its label, for the request (M27). */
  place: FindPlace;
}

/** A trip M23 showed, with what M26 and M27 need around it. */
export interface Prospect {
  trip: SearchTrip;
  campus: { shortName: string; code: string };
  place: FindPlace;
}

/** One search and the rows its page showed. */
interface Layer {
  search: FindSearch;
  rows: Map<string, Prospect>;
}

// The first is M22's search; above it, one for each saved ride's alert page still open, so closing it gives the
// page under it its own rows and points back.
let layers: Layer[] = [];
let direction: SearchTripsQuery['direction'] | null = null;
let listening = false;

/** From the first search on, a sign-out or a new sign-in drops the session. */
function forgetOnAccountChange(): void {
  if (listening) return;
  listening = true;
  getSupabase().auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') forgetFind();
  });
}

const layer = (search: FindSearch): Layer => ({ search, rows: new Map() });

/** M22's search, when one was asked; `layers` may hold only alerts' searches. */
let asked: FindSearch | null = null;

/** M22's Search: this search replaces the last one, and the last one's rows. */
export function startSearch(search: FindSearch): void {
  forgetOnAccountChange();
  asked = { ...search, place: { ...search.place } };
  layers = [layer(asked)];
}

/** A saved ride's alert page, over whatever is open; the returned function closes it. */
export function startSavedSearch(search: FindSearch): () => void {
  forgetOnAccountChange();
  const opened = layer(search);
  layers = [...layers, opened];
  return () => {
    layers = layers.filter((other) => other !== opened);
  };
}

export function currentSearch(): FindSearch | null {
  return asked;
}

/** The rows of `search`'s page, kept by trip id until that page's next read. */
export function rememberResults(search: FindSearch, trips: readonly SearchTrip[]): void {
  const kept = layers.find((other) => other.search === search);
  if (kept === undefined) return;
  kept.rows = new Map(
    trips.map((trip) => [
      trip.tripId.toLowerCase(),
      { trip, campus: search.campus, place: search.place },
    ]),
  );
}

/** A trip of the results, the page opened last first, or null. */
export function prospectTrip(tripId: string): Prospect | null {
  const id = tripId.toLowerCase();
  for (let n = layers.length - 1; n >= 0; n -= 1) {
    const found = layers[n]?.rows.get(id);
    if (found !== undefined) return found;
  }
  return null;
}

/** The direction the member chose on M22 (the swap button), for the next time M22 opens in this session. */
export function rememberDirection(chosen: SearchTripsQuery['direction']): void {
  forgetOnAccountChange();
  direction = chosen;
}

/** The direction chosen earlier in this session, or null (M22 then uses the hour). */
export function rememberedDirection(): SearchTripsQuery['direction'] | null {
  return direction;
}

/** Drops the search, its rows and the remembered direction. */
export function forgetFind(): void {
  asked = null;
  layers = [];
  direction = null;
}
