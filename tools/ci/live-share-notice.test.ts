// tripday/live-share: the flow that proves the live-location notice comes before the phone's own question. Its wait
// for the notice must not be optional, or the flow passes on a build that never shows it (08 `live.disclosure`).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';

type Step = Record<string, unknown>;

const read = (path: string): Step[] =>
  parseAllDocuments(
    readFileSync(new URL(`../../e2e/maestro/${path}`, import.meta.url), 'utf8'),
  )[1]?.toJS() as Step[];
const steps = read('tripday/live-share.yaml');

// The shared notice sub-flow is read in place of the line that runs it: its steps are this flow's steps.
const NOTICE = '../common/accept-live-notice.yaml';
const flatten = (list: Step[]): Step[] =>
  list.flatMap((step) => {
    if (step['runFlow'] === NOTICE) return read('common/accept-live-notice.yaml');
    const sub = (step['runFlow'] as { commands?: Step[] } | undefined)?.commands;
    return sub === undefined ? [step] : [step, ...flatten(sub)];
  });

describe('live-share, at Start trip', () => {
  const all = flatten(steps);
  const tapped = all.findIndex((step) => step['tapOn'] === 'Start trip');
  const permission = all.findIndex((step) =>
    JSON.stringify(step['extendedWaitUntil'] ?? null).includes('While using the app'),
  );
  const between = all.slice(tapped + 1, permission);

  it('waits for the notice before the phone asks, and the wait is not optional', () => {
    expect(tapped).toBeGreaterThan(-1);
    expect(permission).toBeGreaterThan(tapped);
    const waits = between.filter((step) =>
      JSON.stringify(step['extendedWaitUntil'] ?? null).includes('"visible":{"id":"live-consent"}'),
    );
    expect(waits).toHaveLength(1);
    expect((waits[0]?.['extendedWaitUntil'] as { optional?: boolean }).optional).not.toBe(true);
    // Then its button is scrolled to, which is required too.
    const scrolls = between.filter((step) =>
      JSON.stringify(step['scrollUntilVisible'] ?? null).includes('live-consent-confirm'),
    );
    expect(scrolls).toHaveLength(1);
    expect((scrolls[0]?.['scrollUntilVisible'] as { optional?: boolean }).optional).not.toBe(true);
  });

  it('taps the notice itself, not only when it shows', () => {
    const taps = between.filter(
      (step) => JSON.stringify(step['tapOn'] ?? null) === '{"id":"live-consent-confirm"}',
    );
    expect(taps).toHaveLength(1);
    const guarded = between.some((step) =>
      JSON.stringify((step['runFlow'] as { when?: unknown } | undefined)?.when ?? null).includes(
        'live-consent-confirm',
      ),
    );
    expect(guarded).toBe(false);
  });
});
