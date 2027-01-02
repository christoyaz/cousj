// find/search-request raises the trip sheet to reach the driver's row at large text only: at normal size the row
// must be in view as the sheet opens, so the step must not run there and hide that.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';

type RunFlow = { when?: Record<string, unknown>; commands?: unknown[] };

const steps = parseAllDocuments(
  readFileSync(new URL('../e2e/maestro/find/search-request.yaml', import.meta.url), 'utf8'),
)[1]?.toJS() as { runFlow?: RunFlow }[];

describe('find/search-request, the driver row on the trip sheet', () => {
  it('raises the sheet only at large text, and only when the row is not in view', () => {
    const raises = steps.filter((step) =>
      JSON.stringify(step.runFlow?.commands ?? null).includes('scrollUntilVisible'),
    );
    const raise = raises.find((step) =>
      JSON.stringify(step.runFlow?.commands).includes('trip.sheet-handle'),
    );
    expect(raise?.runFlow?.when?.['true']).toBe(
      "${typeof MAESTRO_FONT_SCALE !== 'undefined' && Number(MAESTRO_FONT_SCALE) >= 1.6}",
    );
    expect(raise?.runFlow?.when?.['notVisible']).toContain('Karim Haddad');
  });
});
