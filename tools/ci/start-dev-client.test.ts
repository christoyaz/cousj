// The start of every phone flow: Expo's first-run developer-menu notice has to go, also at large text, where its
// « Continue » is below the screen (run 51802868294, w360, font 2.0: the sheet stayed over the sign-in page).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';

const flow = readFileSync(
  resolve(import.meta.dirname, '../../e2e/maestro/common/start-dev-client.yaml'),
  'utf8',
);
const steps = parseAllDocuments(flow)[1]?.toJS() as unknown[];
const MENU = 'This is the developer menu.*';

describe('common/start-dev-client.yaml', () => {
  it('closes the developer menu with back when its Continue button is off the screen', () => {
    expect(steps).toContainEqual({
      runFlow: { when: { visible: MENU }, commands: ['back'] },
    });
  });

  it('waits for the menu too, after the bundle loads', () => {
    expect(flow).toContain(`Continue|${MENU}|Sign in with your USJ account`);
  });
});
