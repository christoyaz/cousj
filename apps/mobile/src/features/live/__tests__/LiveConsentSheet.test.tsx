// M38, the live-location consent at the first Publish (05 M20, M21, S0-103; 08 §20.8; the S7-Published F2
// board): a sheet over the review titled "Live location while you drive", the published live-location notice in
// full in a scrolling box named "About live location" (never trimmed: it is the store and legal disclosure),
// then Share my location and Not now. Share my location records the text that was shown; it is off until the
// text has come, and busy while the grant is sent. Not now closes the sheet: nothing is recorded or published.
// The text that could not be read is an error with Try again, never an empty consent.
import { fireEvent, screen } from '@testing-library/react-native';
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { renderWithI18n } from '../../../test/render';
import { LiveConsentSheet, type LiveConsentText } from '../components/LiveConsentSheet';

// The library's modal draws its children in place (the ConfirmSheet tests cover the sheet itself).
const mockModal = jest.fn();
function MockBottomSheetModal(props: { ref?: Ref<unknown>; children?: ReactNode }) {
  const { ref, children } = props;
  mockModal(props);
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
// The legal feature's index also holds M66's route, which reaches the boot's cache and the Supabase client:
// neither is used here.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../lib/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));

const NOTICE =
  'To offer rides, you share your live location while you drive.\n\nYour location is sent live and never stored.';
const ready: LiveConsentText = { status: 'ready', version: 'live_location@v2', bodyMd: NOTICE };
const handlers = { onAccept: jest.fn(), onNotNow: jest.fn(), onRetry: jest.fn() };

describe('LiveConsentSheet (M38)', () => {
  beforeEach(() => Object.values(handlers).forEach((handler) => handler.mockClear()));

  it('shows the title and the whole notice in its named scrolling box', async () => {
    await renderWithI18n(<LiveConsentSheet visible text={ready} {...handlers} />);
    expect(screen.getByRole('header', { name: 'Live location while you drive' })).toBeOnTheScreen();
    expect(screen.getByLabelText('About live location')).toBeOnTheScreen();
    expect(
      screen.getByText('To offer rides, you share your live location while you drive.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Your location is sent live and never stored.')).toBeOnTheScreen();
  });

  // A drag that begins on the notice must scroll it: with the sheet's own content drag on, Android gives the drag
  // to the sheet and the notice stays put, most of the sheet at large text.
  it('leaves a drag on the notice to the scroll, not to the sheet', async () => {
    await renderWithI18n(<LiveConsentSheet visible text={ready} {...handlers} />);
    expect(mockModal).toHaveBeenLastCalledWith(
      expect.objectContaining({ enableContentPanningGesture: false }),
    );
  });

  it('records the version shown with Share my location', async () => {
    await renderWithI18n(<LiveConsentSheet visible text={ready} {...handlers} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Share my location' }));
    expect(handlers.onAccept).toHaveBeenCalledWith('live_location@v2');
  });

  it('closes with Not now and records nothing', async () => {
    await renderWithI18n(<LiveConsentSheet visible text={ready} {...handlers} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(handlers.onNotNow).toHaveBeenCalledTimes(1);
    expect(handlers.onAccept).not.toHaveBeenCalled();
  });

  it('cannot be accepted before the notice has come', async () => {
    await renderWithI18n(<LiveConsentSheet visible text={{ status: 'loading' }} {...handlers} />);
    const accept = screen.getByRole('button', { name: 'Share my location' });
    expect(accept).toBeDisabled();
    await fireEvent.press(accept);
    expect(handlers.onAccept).not.toHaveBeenCalled();
  });

  it('is busy while the grant is sent', async () => {
    await renderWithI18n(<LiveConsentSheet visible text={ready} recording {...handlers} />);
    expect(screen.getByRole('button', { name: 'Share my location' })).toBeBusy();
  });

  it('offers Try again when the notice could not be read, and nothing to accept', async () => {
    await renderWithI18n(
      <LiveConsentSheet
        visible
        text={{ status: 'error', message: 'No connection.' }}
        {...handlers}
      />,
    );
    expect(screen.getByText('No connection.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Share my location' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(handlers.onRetry).toHaveBeenCalledTimes(1);
  });
});
