/**
 * @jest-environment node
 */
import { withoutFab } from '../without-dev-fab';

describe("without-dev-fab: the e2e run's build shows no floating developer button", () => {
  it("sets the dev menu's manifest switch off, once, and keeps the other entries", () => {
    const application = {
      $: { 'android:name': '.MainApplication' },
      'meta-data': [{ $: { 'android:name': 'other', 'android:value': 'x' } }],
    };
    const once = withoutFab(withoutFab(application));
    expect(once['meta-data']).toEqual([
      { $: { 'android:name': 'other', 'android:value': 'x' } },
      { $: { 'android:name': 'EXDevMenuShowFloatingActionButton', 'android:value': 'false' } },
    ]);
  });
});
