// jpeg-js 0.4.4 vendored for media-upload (ADR 0031): upstream's files with one edit each (an ES export). A change to
// them is deliberate: redo it from the published package and update the hash here.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(import.meta.dirname, '../../supabase/functions/_shared/vendor/jpeg-js');
const PINNED = {
  LICENSE: 'c0a8512eabe960492fefd4f287523eb3b5ca1518ca37ef0ec83344cd7f089cb8',
  'decoder.js': '59f438c192f497255126eaa0237aa62e6fde841a2d6fd403b35bb189a63a95ab',
  'encoder.js': '6cecc0befa66ecf3e6a9b47970df6f3ec20c8dcf3a6367045351458f3efa5e2b',
};

describe('vendored jpeg-js', () => {
  it('holds exactly the reviewed files', () => {
    expect(readdirSync(DIR).sort()).toEqual(Object.keys(PINNED).sort());
    for (const [name, hash] of Object.entries(PINNED)) {
      const text = readFileSync(join(DIR, name), 'utf8').replace(/\r\n/g, '\n');
      expect(createHash('sha256').update(text).digest('hex'), name).toBe(hash);
    }
  });
});
