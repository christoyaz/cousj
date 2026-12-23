// The iOS simulator lane's free-minute budget (design 09 §5.10; 01 AR-9, §16; ADR 0003; B06). Codemagic's
// free macOS M2 minutes on a personal account fell from 500 (read 21 Sep 2026) to 250 a month (the project's PC
// manager reported the cut on 16 Dec 2026); its pricing page, https://docs.codemagic.io/billing/pricing/, says 250
// when read on 21 Dec 2026 and gives no change date. The lane's only guards are the label gate
// of ios-sim.yml (pinned in ios-sim-run.test.ts's workflow tests) and the absence of a push trigger, so the
// numbers in the lane's files and docs are what keeps the student from planning on minutes that do not exist.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');

// Files that state the Codemagic allowance as a current fact. The dated research under docs/design/research
// keeps the 500 it recorded on 21 Sep 2026 (past evidence, never rewritten).
const FILES = [
  'codemagic.yaml',
  'docs/adr/0003-ios-simulator-lane.md',
  'docs/design/00-DESIGN-INDEX.md',
  'docs/design/01-architecture.md',
  'docs/design/09-engineering-workflow.md',
];

describe('iOS lane free-minute budget (Codemagic: 250 a month)', () => {
  it.each(FILES)('%s no longer plans on 500 free macOS minutes', (path) => {
    const stale = read(path)
      .split('\n')
      .filter(
        (line) =>
          !line.includes('Amended Wed 11 Nov 2026') &&
          /\b500 (free )?(macOS|minutes)\b|\bof 500\b|\b500 Codemagic|every two days|two-day/i.test(
            line,
          ),
      );
    expect(stale).toEqual([]);
  });

  it('codemagic.yaml, ADR 0003 and design 01 and 09 state the 250 minutes', () => {
    expect(read('codemagic.yaml')).toMatch(/250 free macOS M2[\s#]+minutes a month/);
    expect(read('docs/adr/0003-ios-simulator-lane.md')).toMatch(/250 macOS M2 minutes a month/);
    expect(read('docs/design/01-architecture.md')).toMatch(
      /Codemagic iOS simulator lane \| 250 free macOS minutes/,
    );
    expect(read('docs/design/09-engineering-workflow.md')).toMatch(
      /\| Codemagic iOS lane[^|\n]*\|[^\n]*of 250 \|/,
    );
  });

  it('one build cannot spend more than a quarter of the month (max_build_duration)', () => {
    const lane = parse(read('codemagic.yaml')) as {
      workflows: Record<string, { max_build_duration?: number }>;
    };
    expect(lane.workflows['ios-sim-lane']?.max_build_duration).toBeLessThanOrEqual(60);
  });

  it('ios-sim.yml has no push trigger: the merge-triggered run of 09 §5.1 is not built, so nothing spends minutes by itself', () => {
    const on = (parse(read('.github/workflows/ios-sim.yml')) as { on: Record<string, unknown> }).on;
    expect(Object.keys(on).sort()).toEqual(['pull_request', 'workflow_call', 'workflow_dispatch']);
  });
});
