// ops-health's host side (design 01 §14.5; B17): what the backup job leaves in the status folder (backup_ok,
// disk), and the OSRM liveness probe. Fictitious values only. Nothing here reads a real folder: the reader is
// given the file contents.
import assert from 'node:assert/strict';
import { parseDisk, parseStamp, probeOsrm, readHostStatus } from './host.ts';

Deno.test('a stamp is one UTC time, nothing else', () => {
  assert.equal(parseStamp('2026-12-18T02:30:05Z\n'), '2026-12-18T02:30:05Z');
  for (const bad of [
    '',
    '\n',
    '2026-12-18',
    '2026-12-18T02:30:05+02:00',
    '2026-12-18T02:30:05Z extra',
    '2026-13-45T99:99:99Z',
    'old',
    '2026-12-18T02:30:05Z\n2026-12-19T02:30:05Z\n',
  ]) {
    assert.equal(parseStamp(bad), null, JSON.stringify(bad));
  }
});

Deno.test('the disk file is a UTC time and a whole percentage from 0 to 100', () => {
  assert.deepEqual(parseDisk('2026-12-18T02:30:00Z 42\n'), { at: '2026-12-18T02:30:00Z', pct: 42 });
  assert.deepEqual(parseDisk('2026-12-18T02:30:00Z 100'), { at: '2026-12-18T02:30:00Z', pct: 100 });
  assert.deepEqual(parseDisk('2026-12-18T02:30:00Z 0'), { at: '2026-12-18T02:30:00Z', pct: 0 });
  for (const bad of [
    '',
    '42',
    '2026-12-18T02:30:00Z',
    '2026-12-18T02:30:00Z 101',
    '2026-12-18T02:30:00Z -1',
    '2026-12-18T02:30:00Z 4.2',
    '2026-12-18T02:30:00Z 42%',
    '2026-12-18T02:30:00Z 42 43',
    'garbage 42',
  ]) {
    assert.equal(parseDisk(bad), null, JSON.stringify(bad));
  }
});

Deno.test('no status folder configured means the host is not monitored', async () => {
  assert.equal(await readHostStatus(undefined, () => Promise.reject(new Error('read'))), undefined);
  assert.equal(await readHostStatus('', () => Promise.reject(new Error('read'))), undefined);
});

Deno.test('the two files are read by name from the folder; a missing file is a null', async () => {
  const asked: string[] = [];
  const files: Record<string, string> = {
    '/status/backup_ok': '2026-12-18T02:30:05Z\n',
    '/status/disk': '2026-12-18T02:00:00Z 61\n',
  };
  const read = (path: string): Promise<string> => {
    asked.push(path);
    const text = files[path];
    return text === undefined ? Promise.reject(new Error('missing')) : Promise.resolve(text);
  };
  assert.deepEqual(await readHostStatus('/status', read), {
    backup_at: '2026-12-18T02:30:05Z',
    disk_at: '2026-12-18T02:00:00Z',
    disk_used_pct: 61,
  });
  assert.deepEqual(asked.sort(), ['/status/backup_ok', '/status/disk']);
  // a trailing slash is the same folder
  assert.deepEqual(await readHostStatus('/status/', read), await readHostStatus('/status', read));

  delete files['/status/backup_ok'];
  assert.deepEqual(await readHostStatus('/status', read), {
    backup_at: null,
    disk_at: '2026-12-18T02:00:00Z',
    disk_used_pct: 61,
  });
  files['/status/disk'] = 'not a disk file';
  assert.deepEqual(await readHostStatus('/status', read), {
    backup_at: null,
    disk_at: null,
    disk_used_pct: null,
  });
});

Deno.test(
  'OSRM: not deployed is null, a plausible route is true, anything else false',
  async () => {
    assert.equal(await probeOsrm(undefined), null);
    const answers = (distanceM: number, durationS: number) => ({
      drive: (points: [number, number][]) => {
        assert.equal(points.length, 2);
        return Promise.resolve({ distanceM, durationS });
      },
    });
    assert.equal(await probeOsrm(answers(4_200, 420)), true);
    assert.equal(await probeOsrm(answers(0, 0)), false);
    assert.equal(await probeOsrm(answers(900_000, 40_000)), false);
    assert.equal(
      await probeOsrm({ drive: () => Promise.reject(new Error('osrm: unavailable')) }),
      false,
    );
  },
);
