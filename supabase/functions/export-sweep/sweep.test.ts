// export-sweep's work (design 01 §11, 02 §10.1; B43 part 7): every file of the exports bucket that belongs to no ready
// export is removed, and nothing else: a file of a ready export that is not due, a file under an hour old (a build in
// flight), a file whose age is unknown. Against an in-memory bucket; fictitious ids only.
import assert from 'node:assert/strict';
import {
  MAX_REMOVALS,
  YOUNG_MS,
  sweepExports,
  type StoredObject,
  type SweepStorage,
} from './sweep.ts';

const NOW = 1_800_000_000_000;
const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const file = (id: string): string => `${id}.zip`;
const old = (ageMs = 2 * 24 * 3_600_000): StoredObject => ({ createdAt: NOW - ageMs });

class MemoryBucket implements SweepStorage {
  readonly files = new Map<string, StoredObject>();
  readonly removed: string[] = [];
  failRemoveOf = new Set<string>();
  failListOf: string | null = null;
  put(path: string, object: StoredObject): void {
    this.files.set(path, object);
  }
  folders(): Promise<string[]> {
    return Promise.resolve([
      ...new Set([...this.files.keys()].map((path) => path.split('/')[0] ?? '')),
    ]);
  }
  objects(folder: string): Promise<{ name: string; createdAt: number | null }[]> {
    if (this.failListOf === folder) return Promise.reject(new Error('list failed'));
    return Promise.resolve(
      [...this.files.entries()]
        .filter(([path]) => path.startsWith(`${folder}/`))
        .map(([path, object]) => ({
          name: path.slice(folder.length + 1),
          createdAt: object.createdAt,
        })),
    );
  }
  remove(path: string): Promise<boolean> {
    if (this.failRemoveOf.has(path)) return Promise.resolve(false);
    this.removed.push(path);
    this.files.delete(path);
    return Promise.resolve(true);
  }
}

const run = (bucket: MemoryBucket, keep: string[], now = NOW) =>
  sweepExports({ keep: () => Promise.resolve(keep), storage: bucket, now: () => now });

Deno.test(
  'removes the file that belongs to no ready export, and keeps the one that does',
  async () => {
    const bucket = new MemoryBucket();
    bucket.put(`${USER_A}/${file('aaa')}`, old());
    bucket.put(`${USER_A}/${file('bbb')}`, old());
    const summary = await run(bucket, [`${USER_A}/${file('bbb')}`]);
    assert.deepEqual(bucket.removed, [`${USER_A}/${file('aaa')}`]);
    assert.deepEqual([...bucket.files.keys()], [`${USER_A}/${file('bbb')}`]);
    assert.deepEqual(summary, {
      listed: 2,
      kept: 1,
      young: 0,
      removed: 1,
      failed: 0,
      capped: false,
    });
  },
);

Deno.test('keeps a file of a ready export however old it is', async () => {
  const bucket = new MemoryBucket();
  bucket.put(`${USER_A}/${file('aaa')}`, old(400 * 24 * 3_600_000));
  await run(bucket, [`${USER_A}/${file('aaa')}`]);
  assert.deepEqual(bucket.removed, []);
});

Deno.test(
  'keeps a file under an hour old that no ready export names (a build in flight)',
  async () => {
    const bucket = new MemoryBucket();
    bucket.put(`${USER_A}/${file('new')}`, old(YOUNG_MS - 1));
    bucket.put(`${USER_A}/${file('edge')}`, old(YOUNG_MS));
    const summary = await run(bucket, []);
    assert.deepEqual(bucket.removed, [`${USER_A}/${file('edge')}`]);
    assert.equal(summary.young, 1);
    assert.equal(summary.removed, 1);
  },
);

Deno.test('keeps a file whose age is unknown', async () => {
  const bucket = new MemoryBucket();
  bucket.put(`${USER_A}/${file('aaa')}`, { createdAt: null });
  const summary = await run(bucket, []);
  assert.deepEqual(bucket.removed, []);
  assert.equal(summary.young, 1);
});

Deno.test('removes the files of every folder, and a second run finds nothing', async () => {
  const bucket = new MemoryBucket();
  bucket.put(`${USER_A}/${file('aaa')}`, old());
  bucket.put(`${USER_B}/${file('bbb')}`, old());
  bucket.put(`${USER_B}/${file('ccc')}`, old());
  const first = await run(bucket, [`${USER_B}/${file('ccc')}`]);
  assert.equal(first.removed, 2);
  const second = await run(bucket, [`${USER_B}/${file('ccc')}`]);
  assert.deepEqual(second, { listed: 1, kept: 1, young: 0, removed: 0, failed: 0, capped: false });
});

Deno.test('counts a removal that failed and goes on with the rest', async () => {
  const bucket = new MemoryBucket();
  bucket.put(`${USER_A}/${file('aaa')}`, old());
  bucket.put(`${USER_A}/${file('bbb')}`, old());
  bucket.failRemoveOf.add(`${USER_A}/${file('aaa')}`);
  const summary = await run(bucket, []);
  assert.equal(summary.failed, 1);
  assert.equal(summary.removed, 1);
  assert.deepEqual([...bucket.files.keys()], [`${USER_A}/${file('aaa')}`]);
});

Deno.test('removes nothing when the keep list cannot be read, or is not a list', async () => {
  const bucket = new MemoryBucket();
  bucket.put(`${USER_A}/${file('aaa')}`, old());
  await assert.rejects(
    sweepExports({
      keep: () => Promise.reject(new Error('down')),
      storage: bucket,
      now: () => NOW,
    }),
  );
  await assert.rejects(
    sweepExports({
      keep: () => Promise.resolve(null as unknown as string[]),
      storage: bucket,
      now: () => NOW,
    }),
    /keep list/,
  );
  await assert.rejects(
    sweepExports({
      keep: () => Promise.resolve([1] as unknown as string[]),
      storage: bucket,
      now: () => NOW,
    }),
    /keep list/,
  );
  assert.deepEqual(bucket.removed, []);
});

Deno.test('counts a folder that cannot be read as failed and sweeps the others', async () => {
  const bucket = new MemoryBucket();
  bucket.put(`${USER_A}/${file('aaa')}`, old());
  bucket.put(`${USER_B}/${file('bbb')}`, old());
  bucket.failListOf = USER_A;
  const summary = await run(bucket, []);
  assert.deepEqual(bucket.removed, [`${USER_B}/${file('bbb')}`]);
  assert.equal(summary.failed, 1);
  assert.equal(summary.removed, 1);
});

Deno.test('stops with an error when the folders cannot be listed', async () => {
  const bucket = new MemoryBucket();
  bucket.put(`${USER_A}/${file('aaa')}`, old());
  bucket.folders = () => Promise.reject(new Error('list failed'));
  await assert.rejects(run(bucket, []), /list failed/);
  assert.deepEqual(bucket.removed, []);
});

Deno.test(
  'removes at most MAX_REMOVALS in a run and says so, the rest waiting for the next night',
  async () => {
    const bucket = new MemoryBucket();
    for (let index = 0; index < MAX_REMOVALS + 3; index += 1) {
      bucket.put(`${USER_A}/${file(String(index).padStart(5, '0'))}`, old());
    }
    const summary = await run(bucket, []);
    assert.equal(summary.removed, MAX_REMOVALS);
    assert.equal(summary.capped, true);
    assert.equal(bucket.files.size, 3);
  },
);

Deno.test('never removes a name that is not one file of one folder', async () => {
  const bucket = new MemoryBucket();
  bucket.put(`${USER_A}/`, old());
  bucket.put(`${USER_A}/../x`, old());
  bucket.put(`${USER_A}/a/b.zip`, old());
  await run(bucket, []);
  assert.deepEqual(bucket.removed, []);
});
