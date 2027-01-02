// S-OFF on the screens (05 §4.1; 07 §5.9, S0-70, S0-88): the offline strip is under each screen's title
// while the app is offline, with the time data last came, and gone once it is back.
import { act, screen } from '@testing-library/react-native';
import { formatTime } from '../../../lib/time';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n } from '../../../test/render';
import { ChatsScreen } from '../../chat/screens/ChatsScreen';
import { ConversationScreen } from '../../chat/screens/ConversationScreen';
import { ProfileScreen } from '../../profile/screens/ProfileScreen';
import { RequestsScreen } from '../../requests/screens/RequestsScreen';
import { TabShell } from '../../shell/TabShell';
import { OfflineNotice } from '../OfflineNotice';

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  Stack: { Screen: () => null },
  useRouter: () => ({ push: () => undefined }),
  useFocusEffect: () => undefined,
}));
// The header's bell reads its own count (B25): none here.
jest.mock('../../home', () => ({ BellButton: () => null, useHomeBell: () => 0 }));
jest.mock('../../chat/queries', () => ({
  useChats: () => ({
    query: { status: 'loading' },
    retry: () => undefined,
    refresh: () => undefined,
  }),
}));

const LOADED = Date.parse('2026-10-12T04:12:00Z');
const SENTENCE = `You're offline. Showing what was last loaded (updated ${formatTime(new Date(LOADED))}).`;
const noop = () => undefined;
const TITLE = 'Trips';

const SCREENS = {
  'a tab with its empty line': <TabShell screen="trips" title={TITLE} page="background" />,
  'M13 Requests': (
    <RequestsScreen
      state={{ status: 'ready', toAnswer: [], sent: [], history: [] }}
      onOpen={noop}
      onWithdraw={noop}
      onRemoveRideRequest={noop}
      onRetry={noop}
      onHelp={noop}
    />
  ),
  'M15 Profile': (
    <ProfileScreen
      fullName="Maya Khoury"
      verified={false}
      faculty={null}
      onOpen={noop}
      onSignOut={noop}
    />
  ),
  'M42 Chat': (
    <ConversationScreen
      other={{ name: 'Karim Haddad', verified: true }}
      trip={{ direction: 'to_campus', campusCode: 'CST', departureAt: new Date(LOADED) }}
      side="passenger"
      messages={[]}
      now={new Date(LOADED)}
      quickReplies={false}
      readOnly={null}
      draft=""
      onChangeDraft={noop}
      onSend={noop}
      onQuickReply={noop}
      onRetry={noop}
      onBack={noop}
      onOpenPerson={noop}
      onOpenTrip={noop}
      onMore={noop}
    />
  ),
};

afterEach(() => resetConnection());

describe('OfflineNotice', () => {
  it('shows nothing online, the strip offline, and nothing once back', async () => {
    await renderWithI18n(<OfflineNotice />);
    expect(screen.queryByTestId('offline-banner')).toBeNull();
    await act(() => setConnection({ offline: true, lastLoadedAt: LOADED }));
    expect(screen.getByText(SENTENCE)).toBeOnTheScreen();
    await act(() => setConnection({ offline: false }));
    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('says only "You\'re offline." when nothing was loaded', async () => {
    setConnection({ offline: true });
    await renderWithI18n(<OfflineNotice />);
    expect(screen.getByText("You're offline.")).toBeOnTheScreen();
  });
});

describe.each(Object.entries(SCREENS))('S-OFF on %s', (_name, element) => {
  it('has the offline strip while offline', async () => {
    setConnection({ offline: true, lastLoadedAt: LOADED });
    await renderWithI18n(element);
    expect(screen.getByText(SENTENCE)).toBeOnTheScreen();
  });
});

const requests = (state: Parameters<typeof RequestsScreen>[0]['state']) => (
  <RequestsScreen
    state={state}
    onOpen={noop}
    onWithdraw={noop}
    onRemoveRideRequest={noop}
    onRetry={noop}
    onHelp={noop}
  />
);

describe.each([
  ['Requests still loading', requests({ status: 'loading' })],
  ['Requests that failed to load', requests({ status: 'error', retrying: false } as never)],
  ['Chats still loading', <ChatsScreen key="chats" />],
])('S-OFF with nothing loaded: %s', (_name, element) => {
  it('claims no last load', async () => {
    setConnection({ offline: true, lastLoadedAt: LOADED });
    await renderWithI18n(element);
    expect(screen.getByText("You're offline.")).toBeOnTheScreen();
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });
});

describe('S-OFF on a tab with a gap under its title', () => {
  it('puts the strip right under the title, with no gap above it', async () => {
    setConnection({ offline: true });
    await renderWithI18n(<TabShell screen="trips" title={TITLE} page="background" />);
    expect(screen.getByTestId('trips').props.contentContainerStyle).toMatchObject({
      paddingTop: 0,
    });
  });
});

describe('S-OFF on an empty Requests tab', () => {
  it('keeps the strip at the top, with only the empty line centred under it', async () => {
    setConnection({ offline: true });
    await renderWithI18n(
      <RequestsScreen
        state={{ status: 'ready', toAnswer: [], sent: [], history: [] }}
        onOpen={noop}
        onWithdraw={noop}
        onRemoveRideRequest={noop}
        onRetry={noop}
        onHelp={noop}
      />,
    );
    expect(screen.getByTestId('requests')).not.toHaveStyle({ justifyContent: 'center' });
    expect(screen.getByText("You're offline.")).toBeOnTheScreen();
  });
});
