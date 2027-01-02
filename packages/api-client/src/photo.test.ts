// The member's own profile photo (B58; design 05 M45): upload through media-upload, remove_avatar, and the
// 10-minute link of get-media-url.
import { describe, expect, it } from 'vitest';
import { getPhotoLink, removePhoto, uploadPhoto, type PhotoPart } from './photo.ts';

const signal = new AbortController().signal;
const MEMBER = '11111111-1111-4111-8111-111111111111';
const TRIP = '22222222-2222-4222-8222-222222222222';
const part: PhotoPart = {
  name: 'avatar.jpg',
  type: 'image/jpeg',
  bytes: () => Promise.resolve(new Uint8Array([0xff, 0xd8, 0xff])),
};
const LINK = {
  url: 'https://api.example.test/storage/v1/object/sign/avatars/a/b.jpg?token=t',
  expires_at: '2027-01-02T10:10:00.000Z',
  cache_key: 'a/b.jpg',
};

type Answer = { data: unknown; error: unknown; response?: Response };

function functions(answer: Answer) {
  const calls: [string, unknown][] = [];
  return {
    calls,
    functions: {
      invoke: (name: string, options: { body: unknown; signal: AbortSignal }) => {
        calls.push([name, options.body]);
        return Promise.resolve(answer);
      },
    },
  };
}

const refused = (status: number, body: unknown): Answer => ({
  data: null,
  error: new Error('non-2xx'),
  response: new Response(JSON.stringify(body), { status }),
});

describe('uploadPhoto', () => {
  it('sends one file part to media-upload', async () => {
    // Node's FormData takes no plain object, so the test gives its own.
    const parts: unknown[][] = [];
    const form = { append: (...args: unknown[]) => void parts.push(args) };
    const client = functions({ data: { has_photo: true }, error: null });
    const result = await uploadPhoto(client, part, signal, () => form as unknown as FormData);
    expect(result).toEqual({ data: true, error: null });
    expect(parts).toEqual([['photo', part]]);
    expect(client.calls).toEqual([['media-upload', form]]);
  });

  it('gives the function’s refusal as its code', async () => {
    const client = functions(
      refused(400, { code: 'invalid_input', detail: { field: 'photo', rule: 'size' } }),
    );
    const result = await uploadPhoto(client, part, signal, () => ({ append() {} }) as never);
    expect(result.error?.code).toBe('invalid_input');
  });

  it('is an error when the answer is not has_photo', async () => {
    const client = functions({ data: {}, error: null });
    const result = await uploadPhoto(client, part, signal, () => ({ append() {} }) as never);
    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
  });
});

describe('removePhoto', () => {
  it('calls remove_avatar', async () => {
    const calls: string[] = [];
    const client = {
      rpc: (name: 'remove_avatar') => {
        calls.push(name);
        return {
          abortSignal: () => Promise.resolve({ data: null, error: null, status: 204 }),
        };
      },
    };
    expect(await removePhoto(client, signal)).toEqual({ data: true, error: null });
    expect(calls).toEqual(['remove_avatar']);
  });
});

describe('getPhotoLink', () => {
  it.each([
    [{ memberId: MEMBER }, { kind: 'avatar', member_id: MEMBER }],
    [
      { memberId: MEMBER, tripId: TRIP },
      { kind: 'avatar', member_id: MEMBER, trip_id: TRIP },
    ],
    [{ tripId: TRIP }, { kind: 'avatar', trip_id: TRIP }],
  ])('asks get-media-url for %o', async (whose, body) => {
    const client = functions({ data: LINK, error: null });
    const result = await getPhotoLink(client, whose, signal);
    expect(result.data).toEqual({ url: LINK.url, expiresAt: LINK.expires_at, cacheKey: 'a/b.jpg' });
    expect(client.calls).toEqual([['get-media-url', body]]);
  });

  it('gives not_found for a photo the caller may not see', async () => {
    const client = functions(refused(404, { code: 'not_found', detail: { field: 'member_id' } }));
    const result = await getPhotoLink(client, { memberId: MEMBER }, signal);
    expect(result.error?.code).toBe('not_found');
  });
});
