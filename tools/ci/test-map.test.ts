// The tiny map the Android run serves to the emulator (its stack has no tile server): one PMTiles archive with a
// single empty tile, empty glyphs and an empty sprite. Nothing is downloaded.
import { describe, expect, it } from 'vitest';
import { checkPmtilesHeader, campusPoints } from '../tiles/build.ts';
import { answer, TEST_MAP_URL, testArchive } from './test-map.ts';

const get = (path: string, range?: string) => answer(path, range);

describe('test-map', () => {
  it('serves a PMTiles v3 archive whose bounds hold every campus', () => {
    const archive = testArchive();
    expect(checkPmtilesHeader(archive, campusPoints())).toEqual([]);
    const at = (offset: number): number => Number(archive.readBigUInt64LE(offset));
    // root directory: one entry, tile 0, one run; its bytes are the tile's, at the start of the tile data
    const root = archive.subarray(at(8), at(8) + at(16));
    expect([...root]).toEqual([1, 0, 1, at(64), 1]);
    expect(at(64)).toBeGreaterThan(0);
    expect(at(56) + at(64)).toBe(archive.length);
    expect(archive.toString('utf8', at(24), at(24) + at(32))).toBe('{}');
  });

  it('answers a range request with that part only, as the map reads the archive', () => {
    const whole = testArchive();
    expect(get('/test.pmtiles')).toMatchObject({ status: 200 });
    const part = get('/test.pmtiles', 'bytes=0-126');
    expect(part.status).toBe(206);
    expect(part.headers['content-range']).toBe(`bytes 0-126/${String(whole.length)}`);
    expect(Buffer.from(part.body)).toEqual(whole.subarray(0, 127));
    expect(get('/test.pmtiles', 'bytes=0-999999').body).toHaveLength(whole.length);
    expect(get('/test.pmtiles', 'bytes=999999-').status).toBe(416);
  });

  it('gives empty glyphs and an empty sprite, and nothing else', () => {
    expect(get('/fonts/Noto%20Sans%20Regular/0-255.pbf')).toMatchObject({
      status: 200,
      body: Buffer.alloc(0),
    });
    for (const name of ['/sprite.json', '/sprite@2x.json'])
      expect(get(name).body.toString()).toBe('{}');
    for (const name of ['/sprite.png', '/sprite@2x.png'])
      expect(get(name).body.subarray(1, 4).toString()).toBe('PNG');
    for (const name of ['/', '/etc/passwd', '/fonts/../x']) expect(get(name).status).toBe(404);
  });

  it('is on this machine only', () => {
    expect(TEST_MAP_URL).toBe('http://127.0.0.1:8091');
  });
});
