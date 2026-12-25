// Find passengers is on the driver's trip page only while the trip is scheduled with a seat left (03 §4.5: an invite
// needs a scheduled trip). The first card on My trips is the seed's TODAY trip, which is boarding within a minute of
// the demo reset, so a flow that needs Find passengers opens the seed's next scheduled trip (T1) by its key.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const flows = resolve(import.meta.dirname, '../e2e/maestro');
const T1 = 'a2800000-0000-4000-8000-000000000001';
const needFind = readdirSync(flows, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.yaml'))
  .map((name) => ({ name, text: readFileSync(join(flows, name), 'utf8') }))
  // two-campuses.yaml signs in another driver (CSM), who has no trip today.
  .filter(
    ({ text, name }) => text.includes('trip.driver.find') && !name.endsWith('two-campuses.yaml'),
  );

describe('Maestro flows that open Find passengers', () => {
  it('are found', () => {
    expect(needFind.length).toBeGreaterThan(0);
  });

  it.each(needFind)('$name opens T1 by its key, not the first card of My trips', ({ text }) => {
    const before = text.slice(0, text.indexOf('trip.driver.find'));
    expect(before).not.toContain('trips\\.row');
    expect(before).toContain('common/open-trip.yaml');
    expect(before).toContain(T1);
    expect(before).toContain('trip.driver.sheet');
  });
});
