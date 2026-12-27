// media-upload (review-log X1-8; B58): the token checked before the picture is read, the limits, the format, and a
// stored file with no EXIF, location or comment segment. Fictitious pictures and ids.
import assert from 'node:assert/strict';
import encode from '../_shared/vendor/jpeg-js/encoder.js';
import decode from '../_shared/vendor/jpeg-js/decoder.js';
import { MAX_BYTES, uploadHandler } from './upload.ts';

const UID = '5b000000-0000-4000-8000-000000000001';
const ID = '0a000000-0000-4000-8000-000000000001';
const TOKEN = 'aaa.bbb.ccc';
const SECRET_PLACE = 'GPS 33.000 35.000 camera of a test';

function picture(width = 16, height = 8): Uint8Array {
  const data = new Uint8Array(width * height * 4).fill(120);
  return new Uint8Array(encode({ data, width, height }, 90).data);
}

/** The picture with one more segment after the start marker: APP1 (EXIF) or a comment. */
function withSegment(jpeg: Uint8Array, marker: number, text: string): Uint8Array {
  const body = new TextEncoder().encode(text);
  const length = body.length + 2;
  return new Uint8Array([
    ...jpeg.subarray(0, 2),
    0xff,
    marker,
    length >> 8,
    length & 0xff,
    ...body,
    ...jpeg.subarray(2),
  ]);
}

/** The frame header's marker byte, or its component count, changed. */
function patched(jpeg: Uint8Array, offset: number, value: number): Uint8Array {
  const at = jpeg.findIndex((b, i) => b === 0xff && jpeg[i + 1] === 0xc0);
  const copy = jpeg.slice();
  copy[at + offset] = value;
  return copy;
}

interface Call {
  method: string;
  path: string;
  headers: Headers;
  body: Uint8Array;
}

async function run(
  init: {
    photo?: Uint8Array;
    files?: number;
    token?: string | null;
    method?: string;
    length?: number;
    begin?: Response;
    stored?: number;
  } = {},
) {
  const calls: Call[] = [];
  const redirects: (RequestRedirect | undefined)[] = [];
  const lines: string[] = [];
  const handler = uploadHandler({
    config: { supabaseUrl: 'http://kong.test:8000', publicKey: 'pub', serverKey: 'sb_secret_test' },
    newId: () => ID,
    log: (line) => lines.push(line),
    fetch: async (input, requestInit) => {
      redirects.push((requestInit as RequestInit | undefined)?.redirect);
      const request = new Request(input, requestInit);
      const { pathname } = new URL(request.url);
      const body = new Uint8Array(await request.arrayBuffer());
      calls.push({ method: request.method, path: pathname, headers: request.headers, body });
      if (pathname === '/rest/v1/rpc/begin_photo_upload') return init.begin ?? Response.json(UID);
      if (pathname.startsWith('/storage/')) {
        return new Response('{}', { status: init.stored ?? 200 });
      }
      return Response.json(true);
    },
  });
  const form = new FormData();
  for (let i = 0; i < (init.files ?? 1); i += 1) {
    const photo = init.photo ?? picture();
    form.append(`avatar${String(i)}`, new Blob([photo.slice().buffer]), 'avatar.jpg');
  }
  const encoded = new Response(form);
  const bytes = await encoded.arrayBuffer();
  const headers: Record<string, string> = {
    'content-type': encoded.headers.get('content-type') ?? '',
    'content-length': String(init.length ?? bytes.byteLength),
  };
  if (init.token !== null) headers.authorization = `Bearer ${init.token ?? TOKEN}`;
  const method = init.method ?? 'POST';
  const response = await handler(
    new Request('http://fn.test/media-upload', {
      method,
      headers,
      ...(method === 'GET' ? {} : { body: bytes }),
    }),
  );
  const answer = (await response.json()) as { code?: string; detail?: unknown };
  return { redirects, status: response.status, answer, calls, lines };
}

const paths = (calls: Call[]) => calls.map((c) => `${c.method} ${c.path}`);
const BEGIN = 'POST /rest/v1/rpc/begin_photo_upload';

Deno.test(
  'a photo: the member checked first, then stored in their folder, then named',
  async () => {
    const { status, answer, calls, lines } = await run();
    assert.equal(status, 200);
    assert.deepEqual(answer, { has_photo: true });
    assert.deepEqual(paths(calls), [
      BEGIN,
      `POST /storage/v1/object/avatars/${UID}/${ID}.jpg`,
      'POST /rest/v1/rpc/set_avatar',
    ]);
    assert.equal(calls[0]?.headers.get('authorization'), `Bearer ${TOKEN}`);
    assert.equal(calls[0]?.headers.get('apikey'), 'pub');
    assert.equal(calls[1]?.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(JSON.parse(new TextDecoder().decode(calls[2]?.body)), {
      p_uid: UID,
      p_path: `${UID}/${ID}.jpg`,
    });
    assert.deepEqual(lines, ['media-upload: 200']);
  },
);

Deno.test('EXIF, location and comments do not reach the stored file', async () => {
  const photo = withSegment(
    withSegment(picture(), 0xe1, `Exif\0\0${SECRET_PLACE}`),
    0xfe,
    SECRET_PLACE,
  );
  const { status, calls } = await run({ photo });
  assert.equal(status, 200);
  const stored = calls[1]?.body ?? new Uint8Array();
  const text = new TextDecoder('latin1').decode(stored);
  assert.ok(!text.includes('GPS'), 'no location');
  assert.ok(!text.includes('Exif'), 'no EXIF');
  assert.ok(
    !stored.some((b, i) => b === 0xff && (stored[i + 1] === 0xe1 || stored[i + 1] === 0xfe)),
  );
  const image = decode(stored, { useTArray: true });
  assert.deepEqual([image.width, image.height], [16, 8]);
});

Deno.test('not a baseline JPEG of at most 1024 px: refused before anything is stored', async () => {
  const cases: [string, Uint8Array, string][] = [
    ['not a JPEG', new TextEncoder().encode('<svg></svg>'), 'format'],
    ['progressive', patched(picture(), 1, 0xc2), 'format'],
    ['CMYK', patched(picture(), 9, 4), 'format'],
    ['cut short', picture().subarray(0, 100), 'format'],
    ['too wide', picture(1025, 8), 'size'],
  ];
  for (const [name, photo, rule] of cases) {
    const { status, answer, calls } = await run({ photo });
    assert.equal(status, 400, name);
    assert.deepEqual(answer, { code: 'invalid_input', detail: { field: 'photo', rule } }, name);
    assert.deepEqual(paths(calls), [BEGIN], name);
  }
});

Deno.test('one file, at most 2 MB, whatever Content-Length says', async () => {
  const declared = await run({ length: MAX_BYTES + 1 });
  assert.equal(declared.status, 400);
  assert.deepEqual(declared.calls, [], 'refused before any call');

  const big = await run({ photo: new Uint8Array(MAX_BYTES + 1), length: 100 });
  assert.deepEqual(big.answer, { code: 'invalid_input', detail: { field: 'photo', rule: 'size' } });
  assert.deepEqual(paths(big.calls), [BEGIN]);

  const two = await run({ files: 2 });
  assert.deepEqual(two.answer, {
    code: 'invalid_input',
    detail: { field: 'photo', rule: 'one_file' },
  });
  assert.deepEqual(paths(two.calls), [BEGIN]);
});

Deno.test('no token, or the database says no: the picture is never stored', async () => {
  const none = await run({ token: null });
  assert.equal(none.status, 401);
  assert.deepEqual(none.calls, []);

  const off = await run({
    begin: Response.json({ message: 'feature_disabled', details: '{}' }, { status: 400 }),
  });
  assert.equal(off.status, 400);
  assert.equal(off.answer.code, 'feature_disabled');
  assert.deepEqual(paths(off.calls), [BEGIN]);

  const forged = await run({ begin: new Response('{}', { status: 401 }) });
  assert.equal(forged.status, 401);
  assert.deepEqual(paths(forged.calls), [BEGIN]);

  assert.equal((await run({ method: 'GET' })).status, 405);
});

Deno.test('the store refuses: no photo is named, and no log line holds an id', async () => {
  const { status, calls, lines } = await run({ stored: 500 });
  assert.equal(status, 502);
  assert.equal(calls.length, 2);
  assert.ok(lines.every((line) => !line.includes(UID) && !line.includes(ID)));
});

// Review, 24 Dec 2026: the decoder reads more than the first frame header, so the whole file is checked and rebuilt
// from the validated segments before anything is decoded.
const join = (...parts: (Uint8Array | number[])[]): Uint8Array => {
  const out: number[] = [];
  for (const part of parts) for (const byte of part) out.push(byte);
  return new Uint8Array(out);
};
const marker = (jpeg: Uint8Array, code: number) =>
  jpeg.findIndex((b, i) => b === 0xff && jpeg[i + 1] === code);

Deno.test(
  'a second frame, extra scans or a segment that lies about its length are refused',
  async () => {
    const base = picture();
    const sof = marker(base, 0xc0);
    const frame = base.subarray(sof, sof + 2 + ((base[sof + 2] ?? 0) << 8) + (base[sof + 3] ?? 0));
    const progressive = frame.slice();
    progressive[1] = 0xc2;
    const scan = marker(base, 0xda);
    const emptyScan = [0xff, 0xda, 0, 6, 0, 0, 63, 0];
    const beforeScan = (extra: Uint8Array | number[]) =>
      join(base.subarray(0, scan), extra, base.subarray(scan));
    // A Huffman table whose 19 values run past its declared length and hide a small frame header there.
    const counts = new Array<number>(16).fill(0);
    counts[7] = frame.length;
    const liar = join([0xff, 0xc4, 0, 19, 0x0f], counts, frame);
    const big = picture(1500, 700);
    const cases: [string, Uint8Array][] = [
      ['two frames', beforeScan(frame)],
      ['a progressive second frame', beforeScan(progressive)],
      ['a scan of no component', beforeScan(emptyScan)],
      ['the same scan twice', join(base.subarray(0, -2), base.subarray(scan))],
      ['a number of lines after the frame', beforeScan([0xff, 0xdc, 0, 4, 0, 8])],
      ['a hidden frame', join(big.subarray(0, 2), liar, big.subarray(2))],
    ];
    for (const [name, photo] of cases) {
      const { status, calls } = await run({ photo });
      assert.equal(status, 400, name);
      assert.deepEqual(paths(calls), [BEGIN], name);
    }
  },
);

Deno.test(
  'a picture with restart markers, fill bytes and bytes after its end is accepted',
  async () => {
    const base = picture();
    const photo = join(base.subarray(0, 2), [0xff], base.subarray(2), [1, 2, 3]);
    assert.equal((await run({ photo })).status, 200);
  },
);

Deno.test('no call of the upload follows a redirect (08 §15.5)', async () => {
  const { status, calls, redirects } = await run();
  assert.equal(status, 200);
  assert.equal(calls.length, 3);
  assert.deepEqual(redirects, ['error', 'error', 'error']);
});
