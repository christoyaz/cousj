// The console's Campuses calls (C07; 06 §9.7, §10): admin_list_campuses() and admin_list_places (moderator or admin,
// reads, not audited), and the writes, which are admin only with MFA and a recent SSO sign-in and write an audit row:
// admin_upsert_campus (`campus.create`, `campus.update`), admin_upsert_place (`place.create`, `place.update`) and
// admin_set_place_active (`place.activate`, `place.deactivate`). Every answer is parsed with @cousj/schemas and settles
// as the other reads do (first-run-reads.ts): the server's parsed error (its `params` hold the numbers a refusal
// carries: `campus_in_use` the count of trips, series and pins, `gate_too_far` the distance and the limit,
// `version_conflict` the stored version), a fault on the way, or the `unknown` error on a malformed answer. The caller
// owns the time limit and passes its abort signal. The server checks every rule; a price or a member's position is
// never in these calls.
import {
  parseAdminCampuses,
  parseAdminPlaces,
  parseCampus,
  parsePlace,
  type CampusRecord,
  type CampusRow,
  type PlaceRow,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The kinds of place the server knows (02 §6.2.2); a list may carry a kind added later. */
export type AdminPlaceKind = 'landmark' | 'highway_exit' | 'meeting_point' | 'campus_gate';

/** A campus's fields as admin_upsert_campus takes them: only the keys that change (06 §9.7). */
export type CampusFields = Partial<{
  id: string;
  code: string;
  name: string;
  short_name: string;
  aliases: string[];
  address: string;
  location: { type: 'Point'; coordinates: [number, number] };
  /** A GeoJSON Polygon, or null for "use a circle". */
  geofence: { type: 'Polygon'; coordinates: [number, number][][] } | null;
  active: boolean;
  sort: number;
}>;

/** A place's fields as admin_upsert_place takes them: only the keys that change. `active` is not one of them. */
export type PlaceFields = Partial<{
  id: string;
  kind: AdminPlaceKind;
  campus_id: string;
  name: string;
  locality: string;
  district: string;
  location: { type: 'Point'; coordinates: [number, number] };
}>;

/** The part of a client the Campuses calls use; a SupabaseClient typed with the generated Database has it. */
export interface CampusClient {
  rpc(name: 'admin_list_campuses', args?: undefined): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'admin_upsert_campus',
    args: { p_campus: CampusFields; p_expected_updated_at: string | null; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'admin_list_places',
    args: { p_campus_id?: string; p_kind?: AdminPlaceKind },
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'admin_upsert_place',
    args: { p_place: PlaceFields; p_expected_updated_at: string | null; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'admin_set_place_active',
    args: { p_place_id: string; p_active: boolean; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** Every campus, closed ones too, in list order, with its counts (moderator or admin). */
export async function adminListCampuses(
  client: CampusClient,
  signal: AbortSignal,
): Promise<RpcResult<CampusRow[]>> {
  return settle(
    await client.rpc('admin_list_campuses').abortSignal(signal),
    signal,
    parseAdminCampuses,
  );
}

export interface UpsertCampusInput {
  campus: CampusFields;
  /** The `updated_at` read with the row; null to create a campus (which starts closed). */
  expectedUpdatedAt: string | null;
  /** 10 to 500 characters, staff only. */
  reason: string;
}

/** Creates or saves a campus (admin only; audited). Closing one can be refused: `last_active_campus`, `campus_in_use`. */
export async function adminUpsertCampus(
  client: CampusClient,
  input: UpsertCampusInput,
  signal: AbortSignal,
): Promise<RpcResult<CampusRecord>> {
  const answer = await client
    .rpc('admin_upsert_campus', {
      p_campus: input.campus,
      p_expected_updated_at: input.expectedUpdatedAt,
      p_reason: input.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseCampus);
}

export interface ListPlacesInput {
  campusId?: string;
  kind?: AdminPlaceKind;
}

/** The places of a campus and/or a kind, closed ones too, at most 500 (moderator or admin). */
export async function adminListPlaces(
  client: CampusClient,
  input: ListPlacesInput,
  signal: AbortSignal,
): Promise<RpcResult<PlaceRow[]>> {
  const args: { p_campus_id?: string; p_kind?: AdminPlaceKind } = {};
  if (input.campusId !== undefined) args.p_campus_id = input.campusId;
  if (input.kind !== undefined) args.p_kind = input.kind;
  return settle(
    await client.rpc('admin_list_places', args).abortSignal(signal),
    signal,
    parseAdminPlaces,
  );
}

export interface UpsertPlaceInput {
  place: PlaceFields;
  /** The `updated_at` read with the row; null to create a place. */
  expectedUpdatedAt: string | null;
  /** 10 to 500 characters, staff only. */
  reason: string;
}

/** Creates or saves a place (admin only; audited). A gate more than 1,000 m from its campus is `gate_too_far`. */
export async function adminUpsertPlace(
  client: CampusClient,
  input: UpsertPlaceInput,
  signal: AbortSignal,
): Promise<RpcResult<PlaceRow>> {
  const answer = await client
    .rpc('admin_upsert_place', {
      p_place: input.place,
      p_expected_updated_at: input.expectedUpdatedAt,
      p_reason: input.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parsePlace);
}

export interface SetPlaceActiveInput {
  placeId: string;
  active: boolean;
  /** 10 to 500 characters, staff only. */
  reason: string;
}

/** Opens or closes a place (admin only; audited); a place is never deleted. */
export async function adminSetPlaceActive(
  client: CampusClient,
  input: SetPlaceActiveInput,
  signal: AbortSignal,
): Promise<RpcResult<PlaceRow>> {
  const answer = await client
    .rpc('admin_set_place_active', {
      p_place_id: input.placeId,
      p_active: input.active,
      p_reason: input.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parsePlace);
}
