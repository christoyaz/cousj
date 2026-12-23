// What a screen reader is told when nothing moved its focus (07 §9.2; WCAG 4.1.3). Android has live
// regions; iOS has none, so the words are announced.
import { render } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { useAnnounce } from './useAnnounce';

function Probe({ text, interrupt }: { text: string | null; interrupt?: boolean }) {
  useAnnounce(text, { interrupt });
  return null;
}

describe('useAnnounce', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('on iOS says the words once, queued, and again only when they change', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const view = await render(<Probe text="one" />);
    await view.rerender(<Probe text="one" />);
    await view.rerender(<Probe text="two" />);
    expect(announce.mock.calls).toEqual([
      ['one', { queue: true }],
      ['two', { queue: true }],
    ]);
  });

  it('interrupts what is being said when asked', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await render(<Probe text="broken" interrupt />);
    expect(announce.mock.calls).toEqual([['broken', { queue: false }]]);
  });

  it('says nothing for no words', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await render(<Probe text={null} />);
    await render(<Probe text="" />);
    expect(announce).not.toHaveBeenCalled();
  });

  it('on Android is silent: the live regions speak', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await render(<Probe text="one" />);
    expect(announce).not.toHaveBeenCalled();
  });
});
