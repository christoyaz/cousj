// "What CoUSJ keeps about you" (05 M58's list, opened by its first row: S0-126 K2; the S11-Privacy board):
// each kind of data with how long it is kept, as plain text (nothing to press), from 08 §20.7's retention
// jobs and 05 M58 as amended (chats read-only 7 days after the trip, S0-126). The wallet line waits for X6.
import { fireEvent, screen } from '@testing-library/react-native';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { WhatWeKeepScreen } from '../screens/WhatWeKeepScreen';

describe('WhatWeKeepScreen (M58, the list)', () => {
  it('lists each kind of data with how long it is kept, and nothing to press but Back', async () => {
    const back = await glyphOf('back');
    await renderWithI18n(<WhatWeKeepScreen onBack={jest.fn()} />);
    expect(screen.getByRole('header', { name: 'What CoUSJ keeps about you' })).toBeOnTheScreen();
    expect(visibleTexts()).toEqual([
      back,
      'What CoUSJ keeps about you',
      'Your profile',
      'While your account exists',
      'Home point, if you save one',
      'Until you remove it or ask to delete your account',
      'Trips and bookings',
      'Kept without your name after 12 months',
      'Chats',
      'Read-only 7 days after the trip, deleted after 30 days unless a report holds them',
      'Live position',
      "Never stored; only a trip's start, end and arrival are recorded",
    ]);
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string)).toEqual([
      'Back',
    ]);
  });

  it('reads each kind and its time as one item', async () => {
    await renderWithI18n(<WhatWeKeepScreen onBack={jest.fn()} />);
    expect(
      screen.getByLabelText(
        "Live position, Never stored; only a trip's start, end and arrival are recorded",
      ),
    ).toBeOnTheScreen();
  });

  it('Back goes back', async () => {
    const onBack = jest.fn();
    await renderWithI18n(<WhatWeKeepScreen onBack={onBack} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
