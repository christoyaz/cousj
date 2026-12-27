// The saved rides (B91; 05 M69): list_saved_searches(), save_search() and delete_saved_search(). Listing and saving
// are refused (invalid_input) while features.saved_searches is off; deleting works with the flag off too. The answer is parsed with
// @cousj/schemas before the caller sees it; the caller owns the time limit and passes its abort signal. The pin
// and the place name are personal data: never log them or an answer.
import {
  parseSavedSearch,
  parseSavedSearchDeleted,
  parseSavedSearches,
  type SavedSearch,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** What save_search keeps: the ride looked for, without its id. */
export type SaveSearchInput = Omit<SavedSearch, 'id'>;

/** The part of a client listSavedSearches uses. */
export interface ListSavedSearchesClient {
  rpc(name: 'list_saved_searches'): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client saveSearch uses. */
export interface SaveSearchClient {
  rpc(
    name: 'save_search',
    args: {
      p_campus_id: string;
      p_direction: string;
      p_pin_lat: number;
      p_pin_lng: number;
      p_point_label: string;
      p_weekdays: number;
      p_window_start: string;
      p_window_end: string;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client deleteSavedSearch uses. */
export interface DeleteSavedSearchClient {
  rpc(
    name: 'delete_saved_search',
    args: { p_id: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The caller's saved rides, oldest first. */
export async function listSavedSearches(
  client: ListSavedSearchesClient,
  signal: AbortSignal,
): Promise<RpcResult<SavedSearch[]>> {
  return settle(
    await client.rpc('list_saved_searches').abortSignal(signal),
    signal,
    parseSavedSearches,
  );
}

/** Saves a ride and answers it; a sixth is refused with `limit_reached`. */
export async function saveSearch(
  client: SaveSearchClient,
  input: SaveSearchInput,
  signal: AbortSignal,
): Promise<RpcResult<SavedSearch>> {
  return settle(
    await client
      .rpc('save_search', {
        p_campus_id: input.campusId,
        p_direction: input.direction,
        p_pin_lat: input.pin.lat,
        p_pin_lng: input.pin.lng,
        p_point_label: input.pointLabel,
        p_weekdays: input.weekdays,
        p_window_start: input.windowStart,
        p_window_end: input.windowEnd,
      })
      .abortSignal(signal),
    signal,
    parseSavedSearch,
  );
}

/** Deletes one of the caller's saved rides. */
export async function deleteSavedSearch(
  client: DeleteSavedSearchClient,
  id: string,
  signal: AbortSignal,
): Promise<RpcResult<{ id: string }>> {
  return settle(
    await client.rpc('delete_saved_search', { p_id: id }).abortSignal(signal),
    signal,
    parseSavedSearchDeleted,
  );
}
