// The member's own profile photo (B58; design 05 M45, review-log X1-8 to X1-10): the upload through media-upload
// (one multipart file part, 01 §7.4), remove_avatar(), and get-media-url's link to a photo the caller may see.
import { parseAvatarLink, parsePhotoUpload, parseRpcError, type AvatarLink } from '@cousj/schemas';
import { settle, type RpcResult } from './first-run-reads.ts';
import { transportError } from './transport-error.ts';

export type { AvatarLink };

/** The one file part: its name, its type and a way to read its bytes (expo's fetch reads them; 05 M45). */
export interface PhotoPart {
  name: 'avatar.jpg';
  type: 'image/jpeg';
  bytes(): Promise<Uint8Array>;
}

/** The part of a SupabaseClient the two function calls use. */
export interface PhotoFunctionClient {
  functions: {
    invoke(
      name: string,
      options: { body: FormData | Record<string, string>; signal: AbortSignal },
    ): Promise<{ data: unknown; error: unknown; response?: Response }>;
  };
}

export interface RemoveAvatarClient {
  rpc(name: 'remove_avatar'): {
    abortSignal(
      signal: AbortSignal,
    ): PromiseLike<{ data: unknown; error: unknown; status: number }>;
  };
}

/** Whose photo: a member's (with the trip that shows it, for a search row), or a trip's driver alone. */
export type PhotoOwner =
  { memberId: string; tripId?: string } | { memberId?: never; tripId: string };

async function invoke<T>(
  client: PhotoFunctionClient,
  name: string,
  body: FormData | Record<string, string>,
  signal: AbortSignal,
  parse: (answer: unknown) => T | null,
): Promise<RpcResult<T>> {
  const { data, error, response } = await client.functions.invoke(name, { body, signal });
  if (error === null || error === undefined) {
    return settle({ data, error: null, status: 200 }, signal, parse);
  }
  if (response === undefined) return settle({ data: null, error, status: 0 }, signal, parse);
  let refusal: unknown;
  try {
    const text = await response.text();
    try {
      const own = JSON.parse(text) as { code?: unknown; detail?: unknown } | null;
      refusal =
        typeof own?.code === 'string'
          ? {
              message: own.code,
              details: own.detail === undefined ? null : JSON.stringify(own.detail),
              hint: `errors.${own.code}`,
            }
          : own;
    } catch {
      refusal = { message: text };
    }
  } catch {
    return settle({ data: null, error, status: 0 }, signal, parse);
  }
  return {
    data: null,
    error: transportError(refusal, response.status, signal) ?? parseRpcError(refusal),
  };
}

/** Sends the picture; the server cleans it again, stores it and names it on the profile. */
export function uploadPhoto(
  client: PhotoFunctionClient,
  part: PhotoPart,
  signal: AbortSignal,
  newForm: () => FormData = () => new FormData(),
): Promise<RpcResult<true>> {
  const form = newForm();
  // The app's fetch takes a part that has bytes(); the DOM types know only Blob.
  form.append('photo', part as unknown as Blob);
  return invoke(client, 'media-upload', form, signal, parsePhotoUpload);
}

/** Removes the caller's photo; no error when there is none. */
export async function removePhoto(
  client: RemoveAvatarClient,
  signal: AbortSignal,
): Promise<RpcResult<true>> {
  const answer = await client.rpc('remove_avatar').abortSignal(signal);
  return settle(answer, signal, () => true);
}

/** A 10-minute link; `not_found` when there is no photo or the caller may not see it. */
export function getPhotoLink(
  client: PhotoFunctionClient,
  owner: PhotoOwner,
  signal: AbortSignal,
): Promise<RpcResult<AvatarLink>> {
  const body: Record<string, string> = { kind: 'avatar' };
  if (owner.memberId !== undefined) body['member_id'] = owner.memberId;
  if (owner.tripId !== undefined) body['trip_id'] = owner.tripId;
  return invoke(client, 'get-media-url', body, signal, parseAvatarLink);
}
