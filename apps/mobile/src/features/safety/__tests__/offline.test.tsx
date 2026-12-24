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
jest.mock('../useBlockedMembers', () => ({
  useBlockedMembers: () => ({
    state: { status: 'ready', members: [{ id: 'm1', fullName: 'Karim Haddad' }] },
    unblockingIds: [],
    unblock: async () => null,
    retry: () => undefined,
  }),
}));
jest.mock('../useMyReports', () => ({
  useMyReports: () => ({ state: { status: 'ready', reports: [] }, retry: () => undefined }),
}));

beforeEach(() => setConnection({ offline: true }));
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
});
