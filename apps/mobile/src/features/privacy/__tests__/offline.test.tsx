// S-OFF (05 §4.1; S0-70) on M59, M60 and the legal pages: the strip, and what needs the server is off.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n } from '../../../test/render';
import { ConsentsScreen } from '../screens/ConsentsScreen';
import { ExportScreen } from '../screens/ExportScreen';
import { LegalDocumentScreen } from '../../legal/screens/LegalDocumentScreen';

const noop = () => undefined;
const nav = { onBack: noop, onRetry: noop, onHelp: noop };

afterEach(() => resetConnection());

const exportPage = (
  <ExportScreen
    state={{ status: 'ready', read: { export: null, nextAllowedAt: null } }}
    now={new Date('2026-12-24T10:00:00Z')}
    requesting={false}
    opening={false}
    onRequest={noop}
    onSave={noop}
    {...nav}
  />
);
const consents = (
  <ConsentsScreen
    state={{ status: 'ready', consents: [] }}
    busy={null}
    onOpen={noop}
    onWithdraw={noop}
    {...nav}
  />
);
const legal = (
  <LegalDocumentScreen
    name="Privacy notice"
    state={{
      status: 'ready',
      document: {
        title: 'Privacy notice',
        version: '1',
        publishedAt: '2026-10-05T10:00:00+03:00',
        bodyMd: 'Text.',
      },
    }}
    {...nav}
  />
);

describe('offline strip', () => {
  it.each([
    ['export', exportPage],
    ['consents', consents],
    ['legal', legal],
  ])('%s says it is offline', async (_name, page) => {
    await renderWithI18n(page);
    await act(() => setConnection({ offline: true }));
    expect(screen.queryByText("You're offline.")).not.toBeNull();
  });

  it('export: Request my data is off while offline', async () => {
    setConnection({ offline: true });
    await renderWithI18n(exportPage);
    expect(screen.getByRole('button', { name: 'Request my data' })).toBeDisabled();
  });

  it('export: Save or share is off while offline', async () => {
    setConnection({ offline: true });
    await renderWithI18n(
      <ExportScreen
        state={{
          status: 'ready',
          read: {
            export: { status: 'ready', expiresAt: '2026-12-26T10:00:00Z' } as never,
            nextAllowedAt: null,
          },
        }}
        now={new Date('2026-12-24T10:00:00Z')}
        requesting={false}
        opening={false}
        onRequest={noop}
        onSave={noop}
        {...nav}
      />,
    );
    expect(screen.getByRole('button', { name: 'Save or share' })).toBeDisabled();
  });

  it('consents: a withdrawal cannot be confirmed while offline', async () => {
    const onWithdraw = jest.fn();
    await renderWithI18n(
      <ConsentsScreen
        state={{
          status: 'ready',
          consents: [
            {
              purpose: 'location_pin',
              state: 'granted',
              version: 'location_pin@v1',
              currentVersion: 'location_pin@v1',
              upToDate: true,
              at: '2026-12-01T10:00:00+02:00',
            } as never,
          ],
        }}
        busy={null}
        onOpen={noop}
        onWithdraw={onWithdraw}
        {...nav}
      />,
    );
    await fireEvent.press(screen.getByTestId('privacy-consent-location_pin'));
    await act(() => setConnection({ offline: true }));
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw' }));
    expect(onWithdraw).not.toHaveBeenCalled();
  });
});
