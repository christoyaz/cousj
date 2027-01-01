// The live-location notice (M38) at large text: its button starts below the screen. A flow that only looked for
// the button, optionally, went on with the notice still up and failed minutes later at another step (arrival,
// run 53059280107). Every flow that answers the notice does it through one sub-flow, which scrolls to the button
// and fails there.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';

const folder = resolve(import.meta.dirname, '../e2e/maestro');
const SUB = 'common/accept-live-notice.yaml';
const read = (name: string) => readFileSync(join(folder, name), 'utf8');
const answering = [
  'common/start-trip.yaml',
  'arrival/arrived-wrap-up.yaml',
  'tripday/live-share.yaml',
  'onboarding/driver-attestation.yaml',
];

describe('the live-location notice in the flows', () => {
  it('is scrolled to, answered and seen gone, none of it optional', () => {
    const steps = parseAllDocuments(read(SUB)).at(-1)?.toJS() as unknown;
    expect(steps).toEqual([
      // The text first: scrolled while it loads, the sheet is too short and the text then pushes the button away.
      { extendedWaitUntil: { visible: { id: 'legal-markdown' }, timeout: 30000 } },
      {
        scrollUntilVisible: {
          element: { id: 'live-consent-confirm', enabled: true },
          centerElement: true,
          timeout: 60000,
        },
      },
      { tapOn: { id: 'live-consent-confirm' } },
      { extendedWaitUntil: { notVisible: { id: 'live-consent' }, timeout: 15000 } },
    ]);
  });

  it.each(answering)('%s answers it through the sub-flow', (name) => {
    expect(read(name)).toContain('accept-live-notice.yaml');
  });

  // A notice that opens after the optional wait must still fail at the notice.
  it.each(['common/start-trip.yaml', 'arrival/arrived-wrap-up.yaml'])(
    '%s checks no notice is left up once the trip has started',
    (name) => {
      const flow = read(name);
      const after = flow.slice(flow.indexOf("notVisible: 'Start trip'"));
      expect(after).toMatch(/- assertNotVisible:\n +id: 'live-consent'/);
    },
  );

  it('is answered nowhere else', () => {
    const own = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(
      (name) =>
        name.endsWith('.yaml') && name !== SUB && read(name).includes('live-consent-confirm'),
    );
    expect(own).toEqual([]);
  });
});
