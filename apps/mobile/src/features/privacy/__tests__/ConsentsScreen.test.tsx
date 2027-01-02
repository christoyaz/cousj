// M59, Consents (05 M59; the S11-Privacy board's Consents phone; 08 §20.9): a pure screen. One row per purpose
// in the server's order, each named by its title and its state: the charter "Accepted v1 · <date>", the privacy
// notice "Read v1 · <date>", location for pins and notifications given, withdrawn or not given, live location
// "Needed to offer rides" with when it was given or withdrawn. The charter and the notice open their text;
// a given location or live-location consent can be withdrawn after a confirmation sheet that says what it
// costs; notifications, and location not given, open the phone's settings (apps cannot change a permission
// themselves). Live location not given is asked when the member offers a ride: its row does nothing. Loading
// and error states as 05 §4.1. The dates are Beirut dates; the people are fictitious.
import type { Consent } from '@cousj/api-client';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { useState } from 'react';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n } from '../../../test/render';
import { ConsentsScreen, type ConsentsScreenProps } from '../screens/ConsentsScreen';

const at = '2026-10-12T09:00:00+03:00';
const entry = (over: Partial<Consent> & Pick<Consent, 'purpose'>): Consent => ({
  state: 'granted',
  version: `${over.purpose}@v1`,
  at,
  currentVersion: `${over.purpose}@v1`,
  upToDate: true,
  ...over,
});
const CONSENTS: Consent[] = [
  entry({ purpose: 'charter', version: 'charter@v1', currentVersion: 'charter@v1' }),
  entry({ purpose: 'privacy_notice', version: 'privacy@v1', currentVersion: 'privacy@v1' }),
  entry({ purpose: 'location_pin' }),
  entry({
    purpose: 'live_location',
    version: 'live_location@v2',
    currentVersion: 'live_location@v2',
  }),
  entry({ purpose: 'notifications', state: 'withdrawn', upToDate: false }),
];

function props(over: Partial<ConsentsScreenProps> = {}): ConsentsScreenProps {
  return {
    state: { status: 'ready', consents: CONSENTS },
    busy: null,
    onOpen: jest.fn(),
    onWithdraw: jest.fn(),
    onBack: jest.fn(),
    onRetry: jest.fn(),
    onHelp: jest.fn(),
    ...over,
  };
}

const button = (name: string) => screen.getByRole('button', { name });

describe('ConsentsScreen (M59)', () => {
  it('names each row by its title and its state, in the server order', async () => {
    await renderWithI18n(<ConsentsScreen {...props()} />);
    expect(screen.getByRole('header', { name: 'Consents' })).toBeOnTheScreen();
    expect(
      screen
        .getAllByRole('button')
        .map((b) => b.props.accessibilityLabel as string)
        .filter((name) => name !== 'Back'),
    ).toEqual([
      'Community charter, Accepted v1 · 12 Oct 2026',
      'Privacy notice, Read v1 · 12 Oct 2026',
      'Location for pins, Given · 12 Oct 2026',
      'Live location sharing, Needed to offer rides · given 12 Oct 2026',
      'Notifications, Withdrawn · 12 Oct 2026 · Open settings',
    ]);
  });

  it('a live-location grant of an older text says a newer version is asked at Start trip', async () => {
    await renderWithI18n(
      <ConsentsScreen
        {...props({
          state: {
            status: 'ready',
            consents: [
              entry({
                purpose: 'live_location',
                version: 'live_location@v1',
                currentVersion: 'live_location@v2',
                upToDate: false,
              }),
            ],
          },
        })}
      />,
    );
    expect(
      button(
        'Live location sharing, Needed to offer rides · v1 given 12 Oct 2026 · v2 is asked at Start trip',
      ),
    ).toBeOnTheScreen();
  });

  it('a consent never given reads "Not given"; live location says it is asked when you offer a ride', async () => {
    await renderWithI18n(
      <ConsentsScreen
        {...props({
          state: {
            status: 'ready',
            consents: [
              entry({
                purpose: 'location_pin',
                state: 'none',
                version: null,
                at: null,
                upToDate: false,
              }),
              entry({
                purpose: 'live_location',
                state: 'none',
                version: null,
                at: null,
                upToDate: false,
              }),
            ],
          },
        })}
      />,
    );
    expect(button('Location for pins, Not given · Open settings')).toBeOnTheScreen();
    expect(
      button('Live location sharing, Needed to offer rides · asked when you offer one'),
    ).toBeDisabled();
  });

  it.each([
    ['Community charter', 'consent.charter'],
    ['Privacy notice', 'document'],
    ['Location for pins', 'spot'],
    ['Live location sharing', 'live'],
    ['Notifications', 'inbox'],
  ] as const)('the "%s" row leads with its icon (M59 board)', async (title, icon) => {
    const glyph = await glyphOf(icon);
    await renderWithI18n(<ConsentsScreen {...props()} />);
    const row = within(screen.getByRole('button', { name: new RegExp(`^${title},`, 'u') }));
    expect(row.getByText(glyph, { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('the charter and the notice open their text', async () => {
    const p = props();
    await renderWithI18n(<ConsentsScreen {...p} />);
    await fireEvent.press(button('Community charter, Accepted v1 · 12 Oct 2026'));
    await fireEvent.press(button('Privacy notice, Read v1 · 12 Oct 2026'));
    expect(p.onOpen).toHaveBeenNthCalledWith(1, 'charter');
    expect(p.onOpen).toHaveBeenNthCalledWith(2, 'privacy_notice');
  });

  it('notifications open the settings', async () => {
    const p = props();
    await renderWithI18n(<ConsentsScreen {...p} />);
    await fireEvent.press(button('Notifications, Withdrawn · 12 Oct 2026 · Open settings'));
    expect(p.onOpen).toHaveBeenCalledWith('settings');
  });

  it('withdrawing location for pins asks first, and says the phone permission is turned off in Settings', async () => {
    const p = props();
    await renderWithI18n(<ConsentsScreen {...p} />);
    await fireEvent.press(button('Location for pins, Given · 12 Oct 2026'));
    expect(screen.getByRole('header', { name: 'Withdraw location for pins?' })).toBeOnTheScreen();
    expect(
      screen.getByText(
        'CoUSJ stops using your location, to place pins and on the home map, until you turn it on again with "Use my location" on the pin map. Apps can\'t turn off the phone\'s permission: to do that too, open Settings.',
      ),
    ).toBeOnTheScreen();
    expect(p.onWithdraw).not.toHaveBeenCalled();
    await fireEvent.press(button('Withdraw'));
    expect(p.onWithdraw).toHaveBeenCalledWith(CONSENTS[2]);
  });

  it('stopping live location says what it costs; Cancel keeps it', async () => {
    const p = props();
    await renderWithI18n(<ConsentsScreen {...p} />);
    await fireEvent.press(
      button('Live location sharing, Needed to offer rides · given 12 Oct 2026'),
    );
    expect(
      screen.getByRole('header', { name: 'Stop sharing your live location?' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        "You won't be able to offer new rides until you accept it again. A trip already under way keeps sharing until it ends.",
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(button('Cancel'));
    expect(p.onWithdraw).not.toHaveBeenCalled();
    expect(screen.queryByRole('header', { name: 'Stop sharing your live location?' })).toBeNull();
  });

  it('while a withdrawal runs, its sheet is busy; once it has run, the sheet closes', async () => {
    let setBusy: (busy: ConsentsScreenProps['busy']) => void = () => undefined;
    function Harness() {
      const [busy, set] = useState<ConsentsScreenProps['busy']>(null);
      setBusy = set;
      return <ConsentsScreen {...props({ busy })} />;
    }
    await renderWithI18n(<Harness />);
    await fireEvent.press(
      button('Live location sharing, Needed to offer rides · given 12 Oct 2026'),
    );
    await act(() => setBusy('live_location'));
    expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeBusy();
    await act(() => setBusy(null));
    await waitFor(() =>
      expect(screen.queryByRole('header', { name: 'Stop sharing your live location?' })).toBeNull(),
    );
  });

  it('shows the loading placeholder', async () => {
    await renderWithI18n(<ConsentsScreen {...props({ state: { status: 'loading' } })} />);
    expect(await screen.findByLabelText('Loading Consents')).toBeOnTheScreen();
  });

  it('shows the error with Try again', async () => {
    const p = props({ state: { status: 'error', text: 'Check your connection.' } });
    await renderWithI18n(<ConsentsScreen {...p} />);
    expect(screen.getByText('Check your connection.')).toBeOnTheScreen();
    await fireEvent.press(button('Try again'));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
    await fireEvent.press(button('Get help'));
    expect(p.onHelp).toHaveBeenCalledTimes(1);
  });

  it('Back goes back', async () => {
    const p = props();
    await renderWithI18n(<ConsentsScreen {...p} />);
    await fireEvent.press(button('Back'));
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });
});
