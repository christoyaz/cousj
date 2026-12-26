// The gallery's busy sheet blocks every way out while it is busy, as the real one does (07 §5.10): the gallery
// must take it away itself, or only a reload would.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { catalogue } from '../catalogue';
import { S } from '../samples';

afterEach(() => jest.useRealTimers());

it('takes the busy sheet away after a moment', async () => {
  jest.useFakeTimers();
  const Sheets = catalogue['ConfirmSheet'] as () => React.JSX.Element;
  await renderWithI18n(<Sheets />);
  await fireEvent.press(screen.getByRole('button', { name: S.showTheBusySheet }));
  expect(screen.getByRole('header', { name: S.cancelThisTrip })).toBeOnTheScreen();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(3000);
  });
  expect(screen.queryByRole('header', { name: S.cancelThisTrip })).toBeNull();
});
