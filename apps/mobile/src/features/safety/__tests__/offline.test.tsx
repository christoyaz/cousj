// 05 §4.1 S-OFF (S0-70) on M62b "My reports" and M63b "Blocked members".
import { screen } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n } from '../../../test/render';
import { BlockedMembersRoute } from '../screens/BlockedMembersRoute';
import { MyReportsRoute } from '../screens/MyReportsRoute';
import { ProfileScreen } from '../../profile/screens/ProfileScreen';

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: () => undefined, back: () => undefined, canGoBack: () => true }),
}));
let mockLoading = false;
jest.mock('../useBlockedMembers', () => ({
  useBlockedMembers: () => ({
    state: mockLoading
      ? { status: 'loading' }
      : { status: 'ready', members: [{ id: 'm1', fullName: 'Karim Haddad' }] },
    unblockingIds: [],
    unblock: () => Promise.resolve(null),
    retry: () => undefined,
  }),
}));
jest.mock('../useMyReports', () => ({
  useMyReports: () => ({
    state: mockLoading ? { status: 'loading' } : { status: 'ready', reports: [] },
    retry: () => undefined,
  }),
}));

beforeEach(() => {
  mockLoading = false;
  setConnection({ offline: true });
});
afterEach(() => resetConnection());

describe('offline strip', () => {
  it('M63b Unblock is off while offline', async () => {
    await renderWithI18n(<BlockedMembersRoute />);
    expect(screen.getByRole('button', { name: /Unblock/ })).toBeDisabled();
  });
  it('control: M15 Profile says the phone is offline', async () => {
    await renderWithI18n(
      <ProfileScreen
        fullName="Maya Khoury"
        verified={false}
        faculty={null}
        onOpen={() => undefined}
        onSignOut={() => undefined}
      />,
    );
    expect(screen.queryByText(/You're offline/)).not.toBeNull();
  });
  it('M63b Blocked members says the phone is offline', async () => {
    await renderWithI18n(<BlockedMembersRoute />);
    expect(screen.queryByText(/You're offline/)).not.toBeNull();
  });
  it('M62b My reports says the phone is offline', async () => {
    await renderWithI18n(<MyReportsRoute />);
    expect(screen.queryByText(/You're offline/)).not.toBeNull();
  });

  it.each([
    ['Blocked members', <BlockedMembersRoute key="b" />],
    ['My reports', <MyReportsRoute key="m" />],
  ])('%s: the time of the last load shows only once something is loaded', async (_name, page) => {
    setConnection({ offline: true, lastLoadedAt: Date.parse('2026-12-24T05:12:00Z') });
    const loaded = await renderWithI18n(page);
    expect(screen.getByText(/updated 07:12/)).toBeOnTheScreen();
    await loaded.unmount();
    mockLoading = true;
    await renderWithI18n(page);
    expect(screen.getByText("You're offline.")).toBeOnTheScreen();
  });
});
