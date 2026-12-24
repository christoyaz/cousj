// M60, Download my data (05 M60; B43): a pure screen. One export per day: with none, a failed or an expired one
// the member can ask (unless the next one is not yet allowed, then the day and time are shown); a preparing one
// says "Preparing your file. We'll notify you."; a ready one offers Save or share. S-LOAD and S-ERR as 05 §4.1.
// What each action does is the caller's. The dates are Beirut dates; the data is fictitious.
import type { DataExportRead } from '@cousj/api-client';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { ExportScreen, type ExportScreenProps } from '../screens/ExportScreen';

const NOW = new Date('2026-12-22T10:00:00+02:00');
const ID = '0b7a3f7e-2d5c-4d1e-9a47-5a1d8c2f6e10';
const row = (status: 'preparing' | 'ready' | 'expired' | 'failed') => ({
  exportId: ID,
  status,
  requestedAt: '2026-12-22T09:00:00+02:00',
  readyAt: status === 'ready' || status === 'expired' ? '2026-12-22T09:05:00+02:00' : null,
  expiresAt: status === 'ready' || status === 'expired' ? '2026-12-23T09:05:00+02:00' : null,
});
const read = (
  status: 'preparing' | 'ready' | 'expired' | 'failed' | null,
  nextAllowedAt: string | null = null,
): DataExportRead => ({ export: status === null ? null : row(status), nextAllowedAt });

function props(over: Partial<ExportScreenProps> = {}): ExportScreenProps {
  return {
    state: { status: 'ready', read: read(null) },
    now: NOW,
    requesting: false,
    opening: false,
    onRequest: jest.fn(),
    onSave: jest.fn(),
    onBack: jest.fn(),
    onRetry: jest.fn(),
    onHelp: jest.fn(),
    requestError: null,
    ...over,
  };
}

describe('ExportScreen (M60)', () => {
  it('with no export, says what the file holds and offers Request my data', async () => {
    const p = props();
    await renderWithI18n(<ExportScreen {...p} />);
    expect(screen.getByRole('header', { name: 'Download my data' })).toBeOnTheScreen();
    expect(screen.getByText(/one file per day/iu)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Request my data' }));
    expect(p.onRequest).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Save or share' })).toBeNull();
  });

  it('shows the day and time the next file may be asked, and disables the request', async () => {
    const p = props({
      state: { status: 'ready', read: read('expired', '2026-12-23T09:05:00+02:00') },
    });
    await renderWithI18n(<ExportScreen {...p} />);
    expect(
      screen.getByText('Your last file has expired. You can ask for a new one.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('You can ask again on Wed 23 Dec at 09:05.')).toBeOnTheScreen();
    const request = screen.getByRole('button', { name: 'Request my data' });
    expect(request).toBeDisabled();
    await fireEvent.press(request);
    expect(p.onRequest).not.toHaveBeenCalled();
  });

  it('asks again at once when the next time has passed', async () => {
    await renderWithI18n(
      <ExportScreen
        {...props({ state: { status: 'ready', read: read(null, '2026-12-22T09:00:00+02:00') } })}
      />,
    );
    expect(screen.getByRole('button', { name: 'Request my data' })).toBeEnabled();
    expect(screen.queryByText(/You can ask again/u)).toBeNull();
  });

  it('a failed export says so and may be asked again', async () => {
    await renderWithI18n(
      <ExportScreen {...props({ state: { status: 'ready', read: read('failed') } })} />,
    );
    expect(screen.getByText("We couldn't prepare your file. You can ask again.")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Request my data' })).toBeEnabled();
  });

  it('a failed request stays written on the page, above the button that asks again', async () => {
    const p = props({
      requestError: 'Something went wrong. Try again, or contact help with code M60.',
    });
    await renderWithI18n(<ExportScreen {...p} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Something went wrong. Try again, or contact help with code M60.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Request my data' }));
    expect(p.onRequest).toHaveBeenCalledTimes(1);
  });

  it('keeps a refusal visible while another file is being prepared', async () => {
    await renderWithI18n(
      <ExportScreen
        {...props({ requestError: 'You can ask for one file per day. Try again tomorrow.' })}
        state={{ status: 'ready', read: read('preparing') }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/one file per day/u);
  });

  it('the failure sits in an assertive live region, and on iOS it is announced when it appears', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
    const restore = jest.replaceProperty(Platform, 'OS', 'ios');
    try {
      await renderWithI18n(<ExportScreen {...props({ requestError: 'No connection.' })} />);
      expect(announce).toHaveBeenCalledWith('No connection.', { queue: false });
      expect(screen.getByRole('alert').props.accessibilityLiveRegion).toBe('assertive');
    } finally {
      restore.restore();
      announce.mockRestore();
    }
  });

  it('shows no alert when the last request did not fail', async () => {
    await renderWithI18n(<ExportScreen {...props()} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a preparing export says it is being prepared and offers no second request', async () => {
    await renderWithI18n(
      <ExportScreen {...props({ state: { status: 'ready', read: read('preparing') } })} />,
    );
    expect(screen.getByText("Preparing your file. We'll notify you.")).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Request my data' })).toBeNull();
  });

  it('while the request runs, it says the file is being prepared', async () => {
    await renderWithI18n(<ExportScreen {...props({ requesting: true })} />);
    expect(screen.getByText("Preparing your file. We'll notify you.")).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Request my data' })).toBeNull();
  });

  it('a ready export offers Save or share, with the time the file stays', async () => {
    const p = props({
      state: { status: 'ready', read: read('ready', '2026-12-23T09:05:00+02:00') },
    });
    await renderWithI18n(<ExportScreen {...p} />);
    expect(screen.getByText('Your file is ready')).toBeOnTheScreen();
    expect(screen.getByText('Available until Wed 23 Dec at 09:05.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Request my data' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save or share' }));
    expect(p.onSave).toHaveBeenCalledTimes(1);
  });

  it('keeps Save or share busy while the link is being made', async () => {
    const p = props({ state: { status: 'ready', read: read('ready') }, opening: true });
    await renderWithI18n(<ExportScreen {...p} />);
    const save = screen.getByRole('button', { name: 'Save or share' });
    await fireEvent.press(save);
    expect(p.onSave).not.toHaveBeenCalled();
  });

  it('loading shows a skeleton and no action', async () => {
    await renderWithI18n(<ExportScreen {...props({ state: { status: 'loading' } })} />);
    expect(await screen.findByTestId('privacy-export-loading')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Request my data' })).toBeNull();
  });

  it('an error shows its text, Try again and Get help, and Back leaves', async () => {
    const p = props({ state: { status: 'error', text: 'We cannot reach CoUSJ.' } });
    await renderWithI18n(<ExportScreen {...p} />);
    expect(screen.getByText('We cannot reach CoUSJ.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
    expect(p.onHelp).toHaveBeenCalledTimes(1);
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });
});

describe('ExportScreen tells a screen reader where the file stands (WCAG 4.1.3)', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
    jest.replaceProperty(Platform, 'OS', 'ios');
  });
  afterEach(() => jest.restoreAllMocks());
  const at = (status: 'preparing' | 'ready') => (
    <ExportScreen {...props({ state: { status: 'ready', read: read(status) } })} />
  );
  let finish: () => void = () => undefined;
  /** The screen while the file is prepared, until `finish` gives it the ready read. */
  function Arriving() {
    const [status, setStatus] = useState<'preparing' | 'ready'>('preparing');
    finish = () => setStatus('ready');
    return at(status);
  }

  it('on iOS says that the file is being prepared, then that it is ready', async () => {
    await renderWithI18n(<Arriving />);
    await act(() => finish());
    expect(announce.mock.calls).toEqual([
      ["Preparing your file. We'll notify you.", { queue: true }],
      ['Your file is ready', { queue: true }],
    ]);
  });

  it('on Android both sit in one polite live region that stays while the words change', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<Arriving />);
    const region = screen.getByTestId('privacy-export-status');
    expect(region).toHaveProp('accessibilityLiveRegion', 'polite');
    await act(() => finish());
    expect(screen.getByTestId('privacy-export-status')).toBe(region);
  });

  it.each([
    ['failed', "We couldn't prepare your file. You can ask again."],
    ['expired', 'Your last file has expired. You can ask for a new one.'],
  ] as const)('on iOS says that the file %s', async (status, words) => {
    await renderWithI18n(at(status as 'ready'));
    expect(announce.mock.calls).toEqual([[words, { queue: true }]]);
  });

  it('"ready" is a sentence, not a section header', async () => {
    await renderWithI18n(at('ready'));
    expect(screen.queryByRole('header', { name: /ready/iu })).toBeNull();
  });
});
