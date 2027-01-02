// M66 "Legal document viewer" (05 §5 M66): a pure screen. A back control named "Back" (07 §5.12) and the
// title on every state; once loaded, "Version 1.2 · published 5 Oct 2026" (the published date in Beirut) and the body
// through LegalMarkdown; while loading, S-LOAD's placeholder; on a failed load, S-ERR with Try again.
// Fixture text only, no real wording.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { LegalDocumentScreen, type LegalDocumentState } from '../screens/LegalDocumentScreen';

const READY: LegalDocumentState = {
  status: 'ready',
  document: {
    title: 'Fixture privacy text',
    version: '1.2',
    // 23:30 UTC on 4 Oct is 02:30 on Mon 5 Oct in Beirut.
    publishedAt: '2026-10-04T23:30:00Z',
    bodyMd: '## Fixture section\n\nA fixture paragraph.',
  },
};

/** The words on screen, without the icon font's glyphs (private-use characters). */
const words = () => visibleTexts().filter((text) => !/^\p{Co}+$/u.test(text));

function renderScreen(state: LegalDocumentState, options: { pseudo?: boolean } = {}) {
  const onBack = jest.fn();
  const onRetry = jest.fn();
  const onHelp = jest.fn();
  const rendered = renderWithI18n(
    <LegalDocumentScreen
      name="Privacy notice"
      state={state}
      onBack={onBack}
      onRetry={onRetry}
      onHelp={onHelp}
    />,
    options,
  );
  return { onBack, onRetry, onHelp, rendered };
}

describe('LegalDocumentScreen: M66', () => {
  it('shows the title, the version with its Beirut date, then the body', async () => {
    await renderScreen(READY).rendered;
    expect(screen.getByRole('header', { name: 'Fixture privacy text' })).toBeOnTheScreen();
    expect(screen.getByText('Version 1.2 · published 5 Oct 2026')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Fixture section' })).toBeOnTheScreen();
    expect(words()).toEqual([
      'Fixture privacy text',
      'Version 1.2 · published 5 Oct 2026',
      'Fixture section',
      'A fixture paragraph.',
    ]);
  });

  it('shows the member the number of the version the server publishes, not its id', async () => {
    const document = {
      ...(READY as Extract<LegalDocumentState, { status: 'ready' }>).document,
      version: 'privacy_notice@v4',
    };
    await renderScreen({ status: 'ready', document }).rendered;
    expect(screen.getByText('Version 4 · published 5 Oct 2026')).toBeOnTheScreen();
  });

  it('"Back" is a 48 dp button on every state that calls onBack', async () => {
    const states: LegalDocumentState[] = [
      READY,
      { status: 'loading' },
      { status: 'error', text: 'No connection. Check your network and try again.' },
    ];
    for (const state of states) {
      const { onBack, rendered } = renderScreen(state);
      const { unmount } = await rendered;
      const back = screen.getByRole('button', { name: 'Back' });
      expectTouchTarget(back);
      await fireEvent.press(back);
      expect(onBack).toHaveBeenCalledTimes(1);
      await unmount();
    }
  });

  it('while loading, titles the page with its name and says "Loading Privacy notice" after 300 ms', async () => {
    await renderScreen({ status: 'loading' }).rendered;
    expect(screen.getByRole('header', { name: 'Privacy notice' })).toBeOnTheScreen();
    expect(await screen.findByLabelText('Loading Privacy notice')).toBeOnTheScreen();
    expect(screen.queryByText(/^Version/)).toBeNull();
  });

  it('on a failed load shows the mapped line and Try again, which calls onRetry', async () => {
    const { onRetry, rendered } = renderScreen({
      status: 'error',
      text: 'No connection. Check your network and try again.',
    });
    await rendered;
    expect(screen.getByRole('header', { name: 'Privacy notice' })).toBeOnTheScreen();
    expect(screen.getByText('No connection. Check your network and try again.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('on a failed load, Get help calls onHelp (B26)', async () => {
    const { onHelp, rendered } = renderScreen({ status: 'error', text: 'No connection.' });
    await rendered;
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(onHelp).toHaveBeenCalledTimes(1);
  });

  it('shows no hard-coded text under the pseudo-locale (05 §13.2)', async () => {
    await renderScreen(READY, { pseudo: true }).rendered;
    const version = words()[1] ?? '';
    expect(version).toMatch(/^\[.*\]$/u);
    expect(version).toContain('1.2');
    expect(screen.getByRole('button', { name: /^\[[^A-Za-z]*\]$/u })).toBeOnTheScreen();
  });
});
