// The zip writer of export-my-data (08 §20.10: one zip, a JSON file and a readable summary; B43 part c). The
// test reads the archive back with its own small reader, per the zip format (PKWARE APPNOTE 4.3): the local
// headers, the central directory and its end record agree, each entry's CRC-32 matches, and the deflated data
// inflates to the bytes written. Fictitious content only.
import assert from 'node:assert/strict';
import { crc32, zip } from './zip.ts';

const text = new TextEncoder();

interface Entry {
  name: string;
  method: number;
  flags: number;
  crc: number;
  data: Uint8Array;
  size: number;
  time: number;
  date: number;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reads every entry through the central directory, checking each against its local header. */
async function unzip(bytes: Uint8Array): Promise<Entry[]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.byteLength - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50, 'the end record closes the file');
  const count = view.getUint16(end + 10, true);
  assert.equal(view.getUint16(end + 8, true), count, 'entries on this disk');
  const cdSize = view.getUint32(end + 12, true);
  const cdOffset = view.getUint32(end + 16, true);
  assert.equal(cdOffset + cdSize, end, 'the central directory ends where the end record starts');
  const entries: Entry[] = [];
  let at = cdOffset;
  for (let i = 0; i < count; i += 1) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const compressed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    assert.equal(view.getUint32(local, true), 0x04034b50, `${name}: its local header`);
    assert.equal(view.getUint32(local + 14, true), crc, `${name}: the same CRC in both headers`);
    assert.equal(view.getUint32(local + 18, true), compressed);
    const localName = view.getUint16(local + 26, true);
    const localExtra = view.getUint16(local + 28, true);
    // The local header must say what the central one says, as a streaming unzipper reads only the local one.
    for (const [label, localAt, centralAt] of [
      ['version', 4, 6],
      ['flags', 6, 8],
      ['method', 8, 10],
      ['time', 10, 12],
      ['date', 12, 14],
    ] as const) {
      assert.equal(
        view.getUint16(local + localAt, true),
        view.getUint16(at + centralAt, true),
        `${name}: ${label}`,
      );
    }
    assert.equal(view.getUint32(local + 22, true), size, `${name}: the same size in both headers`);
    assert.equal(
      new TextDecoder().decode(bytes.subarray(local + 30, local + 30 + localName)),
      name,
      `${name}: the same name in both headers`,
    );
    const start = local + 30 + localName + localExtra;
    const raw = bytes.subarray(start, start + compressed);
    const data = method === 8 ? await inflate(raw) : raw;
    entries.push({
      name,
      method,
      flags,
      crc,
      data,
      size,
      time: view.getUint16(at + 12, true),
      date: view.getUint16(at + 14, true),
    });
    at += 46 + nameLength + extra + comment;
  }
  return entries;
}

Deno.test('crc32 is the zip CRC-32 (the check value of "123456789")', () => {
  assert.equal(crc32(text.encode('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
});

Deno.test('zip writes deflated UTF-8 entries that read back byte for byte', async () => {
  const files = [
    {
      name: 'cousj-export.json',
      data: text.encode(JSON.stringify({ first_name: 'Maya', note: 'é ✓' })),
    },
    { name: 'summary.html', data: text.encode('<!doctype html><p>Your CoUSJ data</p>'.repeat(50)) },
    { name: 'README.txt', data: text.encode('') },
    { name: 'é✓/notes.txt', data: text.encode('non-ASCII name') },
  ];
  const archive = await zip(files, new Date(Date.UTC(2026, 11, 15, 18, 30, 4)));
  const entries = await unzip(archive);
  assert.deepEqual(
    entries.map((entry) => entry.name),
    files.map((file) => file.name),
  );
  for (const [index, entry] of entries.entries()) {
    const file = files[index];
    assert.ok(file !== undefined);
    assert.equal(entry.method, 8, 'deflated');
    assert.equal(entry.flags & 0x0800, 0x0800, 'names flagged UTF-8');
    assert.deepEqual(entry.data, file.data);
    assert.equal(entry.size, file.data.byteLength);
    assert.equal(entry.crc, crc32(file.data));
    // 2026-12-15 18:30:04 UTC, as the DOS fields (seconds in steps of two).
    assert.equal(entry.date, ((2026 - 1980) << 9) | (12 << 5) | 15, 'DOS date');
    assert.equal(entry.time, (18 << 11) | (30 << 5) | 2, 'DOS time');
  }
});

Deno.test('zip refuses a name that could leave the archive folder', async () => {
  const names = [
    '../x.json',
    '/abs.json',
    'a\\b.json',
    '',
    'dir/../x',
    'a\0b',
    'a//b',
    'dir/',
    './x',
    '.',
    'C:/x',
    'a\nb',
    'a\u007f',
    'a\ud800',
  ];
  for (const name of [...names, 'é'.repeat(40000)]) {
    await assert.rejects(zip([{ name, data: new Uint8Array() }], new Date()), /zip: name/);
  }
});

Deno.test('zip refuses a duplicate name and an archive the format cannot hold', async () => {
  const file = { name: 'a.txt', data: new Uint8Array() };
  await assert.rejects(zip([file, file], new Date()), /zip: duplicate name/);
  const many = Array.from({ length: 65536 }, (_, i) => ({ name: `f${i}`, data: new Uint8Array() }));
  await assert.rejects(zip(many, new Date()), /zip: too many files/);
});
