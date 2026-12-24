// Home's list of what waits (05 M11): a task sheet whose rows open pages, so it has a visible Close for a
// member who cannot swipe it down or tap the scrim (WCAG 2.5.7; a11y annotations P9).
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { AttentionLine } from '../components/AttentionLine';

jest.mock('../../../ui/ModalSheet', () => ({
  ModalSheet: ({ visible, children }: { visible: boolean; children: unknown }) =>
    visible ? children : null,
}));

describe('AttentionLine’s list sheet', () => {
  const open = async (onOpen = jest.fn()) => {
    await renderWithI18n(
      <AttentionLine
        attention={{ requestsToAnswer: 2, invites: 1, tripChanges: 0 }}
        onOpen={onOpen}
      />,
    );
    await fireEvent.press(screen.getByTestId('home.attention'));
    return onOpen;
  };

  it('is headed "Needs your attention", the sheet’s title', async () => {
    await open();
    expect(screen.getByRole('header', { name: 'Needs your attention' })).toHaveProp(
      'testID',
      'sheet-title',
    );
  });

  it('has a Close button that closes it and opens nothing', async () => {
    const onOpen = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
  });
});
