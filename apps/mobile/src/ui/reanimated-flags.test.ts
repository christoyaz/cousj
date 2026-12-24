// Reanimated 4.3 to 4.5.1 can drop a finished animation's style before React has it (its issue 10805): a later
// render then puts the view back to its first style, and a bottom sheet at rest vanishes (Android run
// 51633323061, map/no-map). The flag below keeps the style in Reanimated instead, as before 4.3. Jest runs no
// native code: the phone flow map/no-map is the check of the behaviour.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

it('keeps a settled animated style in Reanimated (the flag its native build reads)', () => {
  const app = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8')) as {
    reanimated?: { staticFeatureFlags?: Record<string, boolean> };
  };
  expect(app.reanimated?.staticFeatureFlags?.FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS).toBe(false);
});
