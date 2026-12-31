// The demo scene steps that had no phone flow (B21): each has one now, and it looks for the step's own result.
import { describe, expect, it } from 'vitest';
import { read } from './checks/lib/repo.ts';

const flow = (name: string) => read(`e2e/maestro/${name}.yaml`);

describe.each([
  [
    'tripday/board-by-code',
    'DS-07',
    [
      'visible: "Ride hasn\'t started yet"',
      'copyTextFrom',
      "id: 'tripday.here'",
      "id: 'tripday.code.submit'",
    ],
  ],
  [
    'find/csh-wednesday',
    'DS-06',
    [
      "CAMPUS_CODE: 'CSH'",
      '.*going to .*CSH Humanities.*',
      "assertNotVisible: '.*CST Mar Roukoz.*'",
    ],
  ],
  ['auth/first-run', 'DS-01', ['yara.rizk', "id: 'charter-adult'", "id: 'home-page'"]],
  [
    'trips/edit-time',
    'DS-09',
    ["FIELD: 'trip.edit.leave-at'", '.*was 07:05, now 07:15.*', "id: 'trip.changes.keep'"],
  ],
  [
    'privacy/pages-and-area',
    'DS-11',
    ["id: 'privacy-kept'", "id: 'privacy-consent-charter'", '.*approximate.*'],
  ],
  [
    'privacy/delete-settle-first',
    'DS-11',
    [
      "PERSONA_USERNAME: 'joelle.hayek'",
      'A disagreement you are part of is still open',
      "id: 'privacy-delete-action'",
      "id: 'privacy-goodbye'",
      "id: 'privacy-scheduled'",
    ],
  ],
  // Each attempt of the lane starts from a fresh reset, so the flow must not lean on another flow having run.
  // 09 §4.5: the core suite runs pub-01 for CST and for one Beirut campus, and the lane passes no -e.
  [
    'publish/one-day-to-second-campus',
    'DS-02',
    ['  - core', "CAMPUS_CODE: 'CSH'", 'file: one-day-to-campus.yaml'],
  ],
  ['map/sheet-heights-results', 'DS-03', ['  - core', "id: 'results.sheet-handle'"]],
  ['privacy/location-denied-works', 'DS-11', ['  - core', 'Request pending']],
  ['notifications/inbox-routes', 'DS-09', ['  - core', "id: 'trip.changes.sheet'"]],
])('%s', (name, scene, steps) => {
  it(`carries the tag of ${scene} and looks for its steps`, () => {
    const text = flow(name);
    expect(text).toContain(`- scene:${scene}`);
    for (const step of steps) expect(text).toContain(step);
  });
});

// Emulator run 52000362322: the tap on "Delete my account" landed on the keyboard, which covered most of the button.
describe('privacy/delete-settle-first', () => {
  it('closes the keyboard before it taps the delete button', () => {
    const text = flow('privacy/delete-settle-first');
    const typed = text.indexOf('- inputText:');
    const tap = text.search(/- tapOn:\n\s+id: 'privacy-delete-action'/);
    expect(typed).toBeGreaterThan(-1);
    expect(tap).toBeGreaterThan(typed);
    expect(text.slice(typed, tap)).toContain('- hideKeyboard');
  });
});
