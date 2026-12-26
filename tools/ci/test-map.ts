// The tiny map of the Android run (android-e2e.yml): the local stack has no tile server, and the app draws no map
// without one. One PMTiles v3 archive (04 §4.1) with a single empty tile at zoom 0, so the map loads, shows its
// background and takes taps; empty glyphs and an empty sprite. All made here, nothing downloaded. It listens on
// this machine only; the emulator reaches it through `adb reverse`. maestro-run.ts --map test points the local
// database at it. Usage: node tools/ci/test-map.ts
import { createServer } from 'node:http';

const PORT = 8091;
export const TEST_MAP_URL = `http://127.0.0.1:${String(PORT)}`;

/** A vector tile with one layer, named "empty", and no feature. */
const TILE = Buffer.from([0x1a, 0x09, 0x0a, 0x05, ...Buffer.from('empty'), 0x78, 0x02]);
const METADATA = Buffer.from('{}');
/** Lebanon: west, south, east, north. */
const BOUNDS = [35, 33, 36.7, 34.8] as const;
const HEADER_LENGTH = 127;
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

export function testArchive(): Buffer {
  // one entry: tile id 0, a run of one, the tile's length, offset 0 (written as offset + 1)
  const root = Buffer.from([1, 0, 1, TILE.length, 1]);
  const rootAt = HEADER_LENGTH;
  const metadataAt = rootAt + root.length;
  const tilesAt = metadataAt + METADATA.length;
  const header = Buffer.alloc(HEADER_LENGTH);
  header.write('PMTiles', 0, 'latin1');
  header.writeUInt8(3, 7);
  const numbers = [
    rootAt,
    root.length,
    metadataAt,
    METADATA.length,
    tilesAt, // no leaf directory
    0,
    tilesAt,
    TILE.length,
    1, // addressed tiles, tile entries, tile contents
    1,
    1,
  ];
  numbers.forEach((n, i) => header.writeBigUInt64LE(BigInt(n), 8 + i * 8));
  // clustered; no compression inside or on the tiles; MVT; zoom 0 to 0
  [1, 1, 1, 1, 0, 0].forEach((n, i) => header.writeUInt8(n, 96 + i));
  BOUNDS.forEach((degrees, i) => header.writeInt32LE(Math.round(degrees * 1e7), 102 + i * 4));
  header.writeInt32LE(Math.round(35.6 * 1e7), 119);
  header.writeInt32LE(Math.round(33.9 * 1e7), 123);
  return Buffer.concat([header, root, METADATA, TILE]);
}

export interface Answer {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

const ok = (type: string, body: Buffer): Answer => ({
  status: 200,
  headers: { 'content-type': type },
  body,
});

export function answer(path: string, range?: string): Answer {
  if (path === '/test.pmtiles') {
    const whole = testArchive();
    const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(range ?? '') ?? [];
    if (from === undefined) return ok('application/octet-stream', whole);
    const start = Number(from);
    const end = Math.min(to === '' ? whole.length - 1 : Number(to), whole.length - 1);
    if (start > end) return { status: 416, headers: {}, body: Buffer.alloc(0) };
    return {
      status: 206,
      headers: {
        'content-type': 'application/octet-stream',
        'accept-ranges': 'bytes',
        'content-range': `bytes ${String(start)}-${String(end)}/${String(whole.length)}`,
      },
      body: whole.subarray(start, end + 1),
    };
  }
  if (/^\/fonts\/[^/.]+\/\d+-\d+\.pbf$/.test(path))
    return ok('application/x-protobuf', Buffer.alloc(0));
  if (/^\/sprite(@2x)?\.json$/.test(path)) return ok('application/json', Buffer.from('{}'));
  if (/^\/sprite(@2x)?\.png$/.test(path)) return ok('image/png', PNG_1X1);
  return { status: 404, headers: {}, body: Buffer.alloc(0) };
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  createServer((request, response) => {
    const path = (request.url ?? '').split('?')[0] ?? '';
    const { status, headers, body } = answer(path, request.headers.range);
    response.writeHead(status, { ...headers, 'content-length': body.length });
    response.end(request.method === 'HEAD' ? undefined : body);
  }).listen(PORT, '127.0.0.1');
}
