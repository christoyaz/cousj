// The iPhone pictures of the signed-out screens (work order of 2 Jan 2027, lane 7 step 1): writes the Maestro
// flow that ios-sim-run.ts then runs with `--flows <dir> --suite ios-tour`. Each screen is opened by its link
// and pictured. Simulator pictures: they prove nothing about a real iPhone.
// Usage: node tools/ci/ios-tour.ts <dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The pages a signed-out visitor may open (05 §3.1): the path of each, and the name of its picture. */
export const SIGNED_OUT = [
  { name: 'about', path: 'settings/about' },
  { name: 'help', path: 'help' },
  { name: 'emergency', path: 'emergency' },
  { name: 'privacy', path: 'legal/privacy' },
  { name: 'charter', path: 'legal/charter' },
];

const page = ({
  name,
  path,
}: {
  name: string;
  path: string;
}): string => `- openLink: 'cousj-dev://${path}'
# iOS asks before it opens an app from a link.
- extendedWaitUntil:
    visible: 'Open'
    timeout: 5000
    optional: true
- runFlow:
    when:
      visible: 'Open'
    commands:
      - tapOn: 'Open'
- waitForAnimationToEnd
- takeScreenshot: ios-${name}
`;

/** One flow: a cleared install opens on Welcome, then each signed-out page by its link. */
export const tourFlow = (): string => `appId: app.cousj.dev
tags:
  - ios-tour
---
- launchApp:
    clearState: true
- extendedWaitUntil:
    visible: 'Carpool with the USJ community'
    timeout: 60000
- takeScreenshot: ios-welcome
${SIGNED_OUT.map(page).join('')}`;

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const dir = process.argv[2];
  if (dir === undefined) throw new Error('ios-tour: name the folder to write the flow to');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'tour.yaml'), tourFlow());
}
