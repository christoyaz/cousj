// The 13 months of the fuel-snapshots bucket (design 01 §11; x3-pricing-impact §2.3; B69). Storage is in memory.
import assert from 'node:assert/strict';
import {
  cutoffOf,
  MAX_FAILED,
  MAX_PRUNED,
  MAX_RUN_MS,
  prune,
  type Entry,
  type PruneStorage,
} from './prune.ts';

const NOW = Date.parse('2027-03-15T12:00:00Z');
const OLD = '2026-01-10T08:00:00Z';
const NEW = '2027-03-01T08:00:00Z';
const hash = (n: number): string => n.toString(16).padStart(64, '0');

function memory(files: Record<string, string | null>, failing: string[] = []) {
  const left = new Map(Object.entries(files));
  const listed: string[] = [];
  const storage: PruneStorage = {
    list(prefix) {
      listed.push(prefix);
      const under = prefix === '' ? '' : `${prefix}/`;
      const found = new Map<string, Entry>();
      for (const [path, createdAt] of left) {
        if (!path.startsWith(under)) continue;
        const [name = '', ...rest] = path.slice(under.length).split('/');
        const folder = rest.length > 0;
        found.set(name, { name, folder, createdAt: folder || !createdAt ? null : createdAt });
      }
      return Promise.resolve([...found.values()]);
    },
    remove(path) {
      if (failing.includes(path)) return Promise.resolve(false);
      left.delete(path);
      return Promise.resolve(true);
    },
  };
  return { storage, left, listed };
}

Deno.test('thirteen months back, never a day later at a month end', () => {
  assert.equal(new Date(cutoffOf(NOW)).toISOString(), '2026-02-15T12:00:00.000Z');
  assert.equal(
    new Date(cutoffOf(Date.parse('2027-03-31T00:00:00Z'))).toISOString(),
    '2026-02-28T00:00:00.000Z',
  );
});

Deno.test('removes the pages stored before that, of every source, and no other', async () => {
  const old = `ipt/2026-01-09/${hash(1)}.html`;
  const sheet = `bdl/2026-01-09/${hash(2)}.xls`;
  const young = `ipt/2027-02-26/${hash(3)}.html`;
  const stored = `ipt/2026-01-09/${hash(4)}.html`;
  const run = memory({ [old]: OLD, [sheet]: OLD, [young]: NEW, [stored]: NEW });
  assert.deepEqual(await prune(run.storage, NOW), { removed: 2, failed: 0 });
  assert.deepEqual([...run.left.keys()].sort(), [stored, young].sort());
});

Deno.test('leaves alone what it did not name, and a file whose age is unknown', async () => {
  const files = {
    [`ipt/2026-01-09/notes.txt`]: OLD,
    [`ipt/latest/${hash(1)}.html`]: OLD,
    [`Other/2026-01-09/${hash(2)}.html`]: OLD,
    [`ipt/2026-01-09/${hash(3)}.html`]: null,
  };
  const run = memory(files);
  assert.deepEqual(await prune(run.storage, NOW), { removed: 0, failed: 0 });
  assert.equal(run.left.size, 4);
});

Deno.test('one run removes a bounded number, and counts what could not be removed', async () => {
  const files: Record<string, string> = {};
  for (let n = 0; n < MAX_PRUNED + 5; n += 1) files[`ipt/2026-01-09/${hash(n)}.html`] = OLD;
  const run = memory(files, [`ipt/2026-01-09/${hash(0)}.html`]);
  assert.deepEqual(await prune(run.storage, NOW), { removed: MAX_PRUNED, failed: 1 });
  assert.equal(run.left.size, 5);
});

Deno.test('a folder dated far after today is opened too', async () => {
  const typo = `ipt/2062-09-25/${hash(1)}.html`;
  const run = memory({ [typo]: OLD });
  assert.deepEqual(await prune(run.storage, NOW), { removed: 1, failed: 0 });
});

Deno.test('pages that will not go do not hide the ones after them, up to a few', async () => {
  const stuck = [1, 2].map((n) => `ipt/2026-01-02/${hash(n)}.html`);
  const later = `ipt/2026-01-09/${hash(3)}.html`;
  const run = memory({ [stuck[0]!]: OLD, [stuck[1]!]: OLD, [later]: OLD }, stuck);
  assert.deepEqual(await prune(run.storage, NOW), { removed: 1, failed: 2 });

  const many = Array.from({ length: MAX_FAILED + 3 }, (_, n) => `ipt/2026-01-02/${hash(n)}.html`);
  const all = memory(Object.fromEntries(many.map((path) => [path, OLD])), many);
  assert.deepEqual(await prune(all.storage, NOW), { removed: 0, failed: MAX_FAILED });
});

Deno.test('a folder that cannot be read does not stop the others', async () => {
  const later = `ipt/2026-01-09/${hash(2)}.html`;
  const run = memory({ [`ipt/2026-01-02/${hash(1)}.html`]: OLD, [later]: OLD });
  const list = run.storage.list;
  run.storage.list = (prefix) =>
    prefix === 'ipt/2026-01-02' ? Promise.reject(new Error('down')) : list(prefix);
  assert.deepEqual(await prune(run.storage, NOW), { removed: 1, failed: 1 });
  assert.equal(run.left.has(later), false);
});

Deno.test('a run stops when its time is used up', async () => {
  const files = Object.fromEntries([1, 2, 3].map((n) => [`ipt/2026-01-09/${hash(n)}.html`, OLD]));
  const run = memory(files);
  let clock = 0;
  const tick = () => (clock += MAX_RUN_MS / 3);
  assert.deepEqual(await prune(run.storage, NOW, tick), { removed: 1, failed: 0 });
});

Deno.test(
  'every folder is opened: the age of a page is what the storage says, not its date',
  async () => {
    const nextYear = `ipt/2027-09-25/${hash(1)}.html`;
    const run = memory({ [nextYear]: OLD });
    assert.deepEqual(await prune(run.storage, NOW), { removed: 1, failed: 0 });
  },
);

Deno.test('the time limit also ends a run that only lists', async () => {
  const run = memory(
    Object.fromEntries([1, 2, 3, 4].map((n) => [`ipt/2027-02-0${n}/${hash(n)}.html`, NEW])),
  );
  let clock = 0;
  const tick = () => (clock += MAX_RUN_MS / 2);
  await prune(run.storage, NOW, tick);
  assert.deepEqual(run.listed, ['', 'ipt', 'ipt/2027-02-01']);
});
