// The pickup-code entry's field goes away after an answer, so each button closes the keyboard while the field is
// still there. Closing it as the field unmounts is too late on Android: the keyboard stayed over the trip day's bar
// and the driver saw neither « Navigate » nor « Arrived » (first run of demo/core-scenes, run 52040905749).
import { fireEvent, screen } from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { CodeEntry } from '../screens/CodeEntry';

describe('CodeEntry closes the keyboard (05 M36)', () => {
  const calls: string[] = [];
  const props = {
    busy: false,
    onSubmit: () => calls.push('submit'),
    onWithoutCode: () => calls.push('without'),
    onSkip: () => calls.push('skip'),
  };
  beforeEach(() => {
    calls.length = 0;
    jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {
      calls.push('dismiss');
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('on « Board by code », before the code is sent', async () => {
    await renderWithI18n(<CodeEntry {...props} locked={false} />);
    await fireEvent.changeText(screen.getByTestId('tripday.code.field-input'), '1234');
    await fireEvent.press(screen.getByTestId('tripday.code.submit'));
    expect(calls).toEqual(['dismiss', 'submit']);
  });

  it('on « Not now »', async () => {
    await renderWithI18n(<CodeEntry {...props} locked={false} />);
    await fireEvent.press(screen.getByTestId('tripday.code.skip'));
    expect(calls).toEqual(['dismiss', 'skip']);
  });

  it('on « Picked up without code »', async () => {
    await renderWithI18n(<CodeEntry {...props} locked />);
    await fireEvent.press(screen.getByTestId('tripday.code.without'));
    expect(calls).toEqual(['dismiss', 'without']);
  });
});
