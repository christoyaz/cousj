// arr-01's Start trip: the flow proves the server took the tap before it waits for Arrived. Android run 51509266795
// spent its 5-minute wait on an inactive or absent Arrived with nothing saying whether the trip had started.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';

type Step = Record<string, unknown>;

const flow = readFileSync(
  new URL('../../e2e/maestro/arrival/arrived-wrap-up.yaml', import.meta.url),
  'utf8',
);
const steps = parseAllDocuments(flow)[1]?.toJS() as Step[];

/** Every step in order, a sub-flow's commands after its runFlow. */
const flatten = (list: Step[]): Step[] =>
  list.flatMap((step) => {
    const sub = (step['runFlow'] as { commands?: Step[] } | undefined)?.commands;
    return sub === undefined ? [step] : [step, ...flatten(sub)];
  });

describe('arr-01, after Start trip', () => {
  const all = flatten(steps);
  const tapped = all.findIndex((step) => step['tapOn'] === 'Start trip');
  const waitsForArrived = all.findIndex((step) =>
    JSON.stringify(step['extendedWaitUntil'] ?? null).includes('tripday.action-text'),
  );
  const between = all.slice(tapped + 1, waitsForArrived);
  const must = (wait: object) =>
    between.filter((step) => JSON.stringify(step['extendedWaitUntil']) === JSON.stringify(wait));

  it('waits for the started bar, then for Start trip to be gone, neither of them optional', () => {
    expect(tapped).toBeGreaterThan(-1);
    expect(waitsForArrived).toBeGreaterThan(tapped);
    expect(must({ visible: 'Navigate', timeout: 30_000 })).toHaveLength(1);
    expect(must({ notVisible: 'Start trip', timeout: 30_000 })).toHaveLength(1);
  });

  it('keeps the Arrived wait and its limit', () => {
    expect(all[waitsForArrived]?.['extendedWaitUntil']).toEqual({
      visible: { id: 'tripday.action-text', enabled: true },
      timeout: 300_000,
    });
  });
});
