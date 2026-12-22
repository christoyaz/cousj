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
    const start = local + 30 + localName + localExtra;
    const raw = bytes.subarray(start, start + compressed);
    const data = method === 8 ? await inflate(raw) : raw;
    entries.push({ name, method, flags, crc, data, size });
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
  }
});

Deno.test('zip refuses a name that could leave the archive folder', async () => {
  for (const name of ['../x.json', '/abs.json', 'a\\b.json', '', 'dir/../x']) {
    await assert.rejects(zip([{ name, data: new Uint8Array() }], new Date()), /zip: name/);
  }
});
