/**
 * @jest-environment node
 */
import { darkNavButtons } from '../with-dark-nav-buttons';

describe("with-dark-nav-buttons: the system's three buttons are dark on our white pages", () => {
  it('asks for dark buttons and keeps React Native from choosing them by the phone theme', () => {
    const empty = { resources: { style: [] } };
    const items = darkNavButtons(darkNavButtons(empty)).resources.style?.[0]?.item;
    expect(items?.map((item) => [item.$.name, item._])).toEqual([
      ['android:windowLightNavigationBar', 'true'],
      ['android:enforceNavigationBarContrast', 'false'],
    ]);
  });
});
