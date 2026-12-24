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

let current: FindSearch | null = null;
let direction: SearchTripsQuery['direction'] | null = null;
const shown = new Map<string, Prospect>();
let listening = false;

/** From the first search on, a sign-out or a new sign-in drops the session. */
function forgetOnAccountChange(): void {
  if (listening) return;
  listening = true;
  getSupabase().auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') forgetFind();
  });
}

/** Searches opened by a saved ride's alert: their rows join the ones kept, so a page open under keeps its own. */
const beside = new WeakSet<FindSearch>();

/** M22's Search: this search replaces the last one, and the last one's rows. */
export function startSearch(search: FindSearch): void {
  forgetOnAccountChange();
  current = { ...search, place: { ...search.place } };
  shown.clear();
}

/** A saved ride's alert: it may open over a results or trip page still showing, whose rows stay. */
export function startSavedSearch(search: FindSearch): void {
  forgetOnAccountChange();
  // The object itself, not a copy: rememberResults takes the rows of the search the page holds.
  current = search;
  beside.add(search);
}

export function currentSearch(): FindSearch | null {
  return current;
}

/** M23's rows for `search`, kept by trip id until the next search. */
export function rememberResults(search: FindSearch, trips: readonly SearchTrip[]): void {
  if (search !== current) return;
  if (!beside.has(search)) shown.clear();
  for (const trip of trips) {
    shown.set(trip.tripId.toLowerCase(), { trip, campus: search.campus, place: search.place });
  }
}

/** A trip of the last results, or null. */
export function prospectTrip(tripId: string): Prospect | null {
  return shown.get(tripId.toLowerCase()) ?? null;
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
  current = null;
  direction = null;
  shown.clear();
}
