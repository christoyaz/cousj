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
  /** M22's "Every week" switch. The server's search has no such parameter, so it stays here. */
  weekly?: boolean;
}

/** A trip M23 showed, with what M26 and M27 need around it. */
export interface Prospect {
  trip: SearchTrip;
  campus: { shortName: string; code: string };
  place: FindPlace;
  /**
   * The search asked for every week: the request sheet starts its weekly switch on. Set on every row, so the
   * sheet still offers that switch only for a trip that repeats (`trip.seriesWeekdays`).
   */
  weekly?: boolean;
}

let current: FindSearch | null = null;
let direction: SearchTripsQuery['direction'] | null = null;
const shown = new Map<string, Prospect>();
/** Rows the member has a request on: not offered, and put back when the request is withdrawn. */
const held = new Map<string, Prospect>();

function clearRows(): void {
  shown.clear();
  held.clear();
}
let listening = false;

/** From the first search on, a sign-out or a new sign-in drops the session. */
function forgetOnAccountChange(): void {
  if (listening) return;
  listening = true;
  getSupabase().auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') forgetFind();
  });
}

/** M22's Search: this search replaces the last one, and the last one's rows. */
export function startSearch(search: FindSearch): void {
  forgetOnAccountChange();
  current = { ...search, place: { ...search.place } };
  clearRows();
}

export function currentSearch(): FindSearch | null {
  return current;
}

/** M23's rows for `search`, kept by trip id until the next search. */
export function rememberResults(search: FindSearch, trips: readonly SearchTrip[]): void {
  if (search !== current) return;
  clearRows();
  for (const trip of trips) {
    shown.set(trip.tripId.toLowerCase(), {
      trip,
      campus: search.campus,
      place: search.place,
      weekly: search.weekly === true,
    });
  }
}

/** A trip of the last results, or null. */
export function prospectTrip(tripId: string): Prospect | null {
  return shown.get(tripId.toLowerCase()) ?? null;
}

/** Drops one row: a trip the member holds a seat on, or one the server refused, is not offered again. */
export function forgetProspect(tripId: string): void {
  shown.delete(tripId.toLowerCase());
  held.delete(tripId.toLowerCase());
}

/** A request stands on this trip: the row is set aside, so no page offers it while the request's fate is unknown. */
export function holdProspect(tripId: string): void {
  const key = tripId.toLowerCase();
  const row = shown.get(key);
  if (row === undefined) return;
  held.set(key, row);
  shown.delete(key);
}

/** The member withdrew: the row is offered again. */
export function releaseProspect(tripId: string): void {
  const key = tripId.toLowerCase();
  const row = held.get(key);
  if (row === undefined) return;
  shown.set(key, row);
  held.delete(key);
}

/** The row set aside for a request: the page that sent it still draws from it until a read answers. */
export function heldProspect(tripId: string): Prospect | null {
  return held.get(tripId.toLowerCase()) ?? null;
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
  clearRows();
}
