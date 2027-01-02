// The Android tour's own logic, without a device: its plan names real boards, a node is found in a dump, the
// screen's size and bars are read, and the page lists every board, shot or not.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { findNode, parseDisplay, renderPage, unreached } from './android-tour.ts';
import { NOT_WALKED, PLAN } from './android-tour-plan.ts';
import { parseDump } from './layout-check.ts';

const boards = readdirSync(join(repoRoot, 'docs/design/screens'))
  .filter((file) => file.endsWith('-android.png'))
  .map((file) => file.slice(0, -'-android.png'.length));
const stops = PLAN.flatMap((walk) => [...(walk.welcome ? [walk.welcome] : []), ...walk.stops]);

describe('the plan', () => {
  it('names only boards that exist', () => {
    const named = [...stops.flatMap((s) => s.board ?? []), ...Object.keys(NOT_WALKED)];
    expect(named.filter((board) => !boards.includes(board))).toEqual([]);
  });

  it('names each screen once', () => {
    const names = stops.map((s) => s.name);
    expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
  });

  it('runs only flows that exist', () => {
    const flows = stops
      .flatMap((s) => s.steps)
      .flatMap((step) => ('flow' in step ? step.flow : []));
    expect(
      [...flows, 'tour-sign-in.yaml'].filter(
        (flow) => !existsSync(join(repoRoot, 'e2e/maestro/common', flow)),
      ),
    ).toEqual([]);
  });
});

const dump =
  '<hierarchy rotation="0"><node resource-id="" text="" content-desc="" bounds="[0,0][100,100]">' +
  '<node resource-id="trips.row.1" text="" content-desc="Karim Haddad, today" bounds="[0,10][100,50]" />' +
  '<node resource-id="" text="Not now" content-desc="" bounds="[0,60][100,90]" /></node></hierarchy>';

describe('findNode', () => {
  it('matches a whole resource-id, or a whole text or description', () => {
    const roots = parseDump(dump);
    expect(findNode(roots, { id: 'trips\\.row\\..*' })?.box.y1).toBe(10);
    expect(findNode(roots, { said: 'Not now' })?.box.y1).toBe(60);
    expect(findNode(roots, { said: 'Karim Haddad.*' })?.box.y1).toBe(10);
    expect(findNode(roots, { id: 'trips' })).toBeUndefined();
  });
});

describe('parseDisplay', () => {
  it('reads the override size and density, and the bars of API 34', () => {
    expect(
      parseDisplay(
        'Physical size: 1080x2400\nOverride size: 720x1600',
        'Physical density: 420\nOverride density: 320',
        'InsetsSource id=1 type=statusBars frame=[0,0][720,48] visible=true\n' +
          'InsetsSource id=2 type=navigationBars frame=[0,1504][720,1600] visible=true',
      ),
    ).toEqual({
      display: { width: 720, height: 1600, density: 320, top: 48, bottom: 96 },
      guessed: false,
    });
  });

  it('reads API 30, and says so when it has to guess the bars', () => {
    expect(
      parseDisplay(
        'Physical size: 1080x2400',
        'Physical density: 440',
        'InsetsSource type=ITYPE_STATUS_BAR frame=[0,0][1080,66] visible=true\n' +
          'InsetsSource type=ITYPE_NAVIGATION_BAR frame=[0,2268][1080,2400] visible=true',
      ).display,
    ).toMatchObject({ top: 66, bottom: 132 });
    const guess = parseDisplay('Physical size: 1080x2400', 'Physical density: 480', '');
    expect(guess).toMatchObject({ guessed: true, display: { top: 72, bottom: 144 } });
  });

  it('fails when the size cannot be read', () => {
    expect(() => parseDisplay('', 'Physical density: 420', '')).toThrow('size');
  });
});

describe('the report', () => {
  const shots = [
    {
      name: 'welcome',
      board: 'M02-default',
      stable: false,
      findings: [{ kind: 'cut' as const, node: 'text "<b>"', box: { x1: 0, y1: 0, x2: 1, y2: 1 } }],
      accepted: 0,
    },
  ];

  it('lists every board that has no picture, with a reason', () => {
    const missing = unreached(['M02-default', 'M01-splash', 'M99-new'], shots, [
      { name: 'x', board: undefined, why: 'not on screen' },
    ]);
    expect(missing).toEqual([
      { board: 'M01-splash', why: 'shows for under a second while the app starts' },
      { board: 'M99-new', why: 'no step written yet' },
    ]);
  });

  it('gives the failed stop as the reason', () => {
    expect(
      unreached(['M02-default'], [], [{ name: 'welcome', board: 'M02-default', why: 'no button' }]),
    ).toEqual([{ board: 'M02-default', why: 'the tour stopped at welcome: no button' }]);
  });

  it('escapes what the screen says', () => {
    const page = renderPage('API 34', shots, [], []);
    expect(page).toContain('text &quot;&lt;b&gt;&quot;');
    expect(page).not.toContain('<b>"');
    expect(page).toContain('unstable');
    expect(page).toContain('boards/M02-default-android.png');
  });
});
