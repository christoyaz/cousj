// "What CoUSJ keeps about you" (05 M58's list, opened by its first row: S0-126 K2; the S11-Privacy board):
// each kind of data with how long it is kept, as plain text (nothing to press), from 08 §20.7's retention
// jobs and 05 M58 as amended (chats read-only 7 days after the trip, S0-126). The wallet line waits for X6.
import { fireEvent, screen } from '@testing-library/react-native';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { WhatWeKeepScreen, type WhatWeKeepState } from '../screens/WhatWeKeepScreen';

const ready: WhatWeKeepState = {
  status: 'ready',
  summary: { tripsMonths: 12, chatsReadOnlyHours: 168, chatsDeleteDays: 30 },
};

function screenOf(state: WhatWeKeepState, onBack = jest.fn(), onRetry = jest.fn()) {
  return <WhatWeKeepScreen state={state} onBack={onBack} onRetry={onRetry} onHelp={jest.fn()} />;
}

describe('WhatWeKeepScreen (M58, the list)', () => {
  it('lists each kind of data with how long it is kept, and nothing to press but Back', async () => {
    const back = await glyphOf('back');
    await renderWithI18n(screenOf(ready));
    expect(screen.getByRole('header', { name: 'What CoUSJ keeps about you' })).toBeOnTheScreen();
    expect(visibleTexts()).toEqual([
      back,
      'What CoUSJ keeps about you',
      'Your profile',
      'While your account exists',
      'Trips and bookings',
      'Kept without your name after 12 months, unless a report or disagreement is linked to the trip. Some other records can still name you.',
      'Chats',
      'Read-only 7 days after the trip, deleted after 30 days unless a report or disagreement holds them',
      'Live position',
      "Never stored; only a trip's start, end and arrival are recorded",
    ]);
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string)).toEqual([
      'Back',
    ]);
  });

  it('reads each kind and its time as one item', async () => {
    await renderWithI18n(screenOf(ready));
    expect(
      screen.getByLabelText(
        "Live position, Never stored; only a trip's start, end and arrival are recorded",
      ),
    ).toBeOnTheScreen();
  });

  it('says the times the server sends, hours when they do not make whole days', async () => {
    await renderWithI18n(
      screenOf({
        status: 'ready',
        summary: { tripsMonths: 1, chatsReadOnlyHours: 36, chatsDeleteDays: 1 },
      }),
    );
    expect(
      screen.getByText(
        'Kept without your name after 1 month, unless a report or disagreement is linked to the trip. Some other records can still name you.',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Read-only 36 hours after the trip, deleted after 1 day unless a report or disagreement holds them',
      ),
    ).toBeOnTheScreen();
  });

  it('shows no time until the server has sent them, and offers to try again when it cannot', async () => {
    const loading = await renderWithI18n(screenOf({ status: 'loading' }));
    expect(screen.queryByText('Your profile')).not.toBeOnTheScreen();
    await loading.unmount();
    const onRetry = jest.fn();
    await renderWithI18n(screenOf({ status: 'error', text: 'No connection.' }, jest.fn(), onRetry));
    expect(screen.getByText('No connection.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('Back goes back', async () => {
    const onBack = jest.fn();
    await renderWithI18n(screenOf(ready, onBack));
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
