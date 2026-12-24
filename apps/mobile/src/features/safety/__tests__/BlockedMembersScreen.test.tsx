// M63b, Blocked members (05 M63 "full name only, no mark" and an Unblock button per row). A pure screen fed
// by props. Fictitious personas only (02 §12.1).
import { act, fireEvent, screen } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n, spokenTexts, visibleTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { BlockedMembersScreen, type BlockedMembersScreenProps } from '../index';

const MEMBERS = [
  { id: 'u1', fullName: 'Karim Haddad' },
  { id: 'u2', fullName: 'Georges Abi Nader' },
] as const;

function props(
  state: BlockedMembersScreenProps['state'],
  rest: Partial<BlockedMembersScreenProps> = {},
): BlockedMembersScreenProps {
  return { state, onUnblock: jest.fn(), onRetry: jest.fn(), onHelp: jest.fn(), ...rest };
}
const ready = { status: 'ready', members: MEMBERS } as const;

describe('BlockedMembersScreen (M63b)', () => {
  afterEach(() => jest.useRealTimers());

  it('lists each blocked member by full name with an Unblock button, and nothing else', async () => {
    await renderWithI18n(<BlockedMembersScreen {...props(ready)} />);
    expect(spokenTexts()).toEqual(['Karim Haddad', 'Unblock', 'Georges Abi Nader', 'Unblock']);
    expect(screen.getByTestId('blocked-member-u1')).toHaveProp('role', 'listitem');
    expect(screen.getByTestId('blocked-member-u2')).toHaveProp('role', 'listitem');
  });

  it('shows no Verified mark and no role, even for a member who had one', async () => {
    await renderWithI18n(<BlockedMembersScreen {...props(ready)} />);
    expect(visibleTexts().join(' ')).not.toMatch(/verified|driver|passenger|student/iu);
  });

  it('each Unblock is named for its member and is 48 dp', async () => {
    const p = props(ready);
    await renderWithI18n(<BlockedMembersScreen {...p} />);
    const karim = screen.getByRole('button', { name: 'Unblock Karim Haddad' });
    expectTouchTarget(karim);
    expectTouchTarget(screen.getByRole('button', { name: 'Unblock Georges Abi Nader' }));
    await fireEvent.press(karim);
    expect(p.onUnblock).toHaveBeenCalledTimes(1);
    expect(p.onUnblock).toHaveBeenCalledWith('u1');
  });

  it('unblocking one row makes that button busy and leaves the other usable', async () => {
    const p = props(ready, { unblockingIds: ['u1'] });
    await renderWithI18n(<BlockedMembersScreen {...p} />);
    const karim = screen.getByRole('button', { name: 'Unblock Karim Haddad' });
    expect(karim).toBeBusy();
    expect(karim).toBeDisabled();
    await fireEvent.press(karim);
    expect(p.onUnblock).not.toHaveBeenCalled();
    const georges = screen.getByRole('button', { name: 'Unblock Georges Abi Nader' });
    expect(georges).toBeEnabled();
    await fireEvent.press(georges);
    expect(p.onUnblock).toHaveBeenCalledWith('u2');
  });

  it('empty: "You haven\'t blocked anyone."', async () => {
    await renderWithI18n(<BlockedMembersScreen {...props({ status: 'ready', members: [] })} />);
    expect(screen.getByText("You haven't blocked anyone.")).toBeOnTheScreen();
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it('loads with skeleton rows, said as "Loading Blocked members" after 300 ms', async () => {
    jest.useFakeTimers();
    await renderWithI18n(<BlockedMembersScreen {...props({ status: 'loading' })} />);
    await act(() => jest.advanceTimersByTime(300));
    expect(screen.getByLabelText('Loading Blocked members')).toBeOnTheScreen();
  });

  it('a failed load has Get help, which calls onHelp (B26)', async () => {
    const p = props({ status: 'error' });
    await renderWithI18n(<BlockedMembersScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(p.onHelp).toHaveBeenCalledTimes(1);
  });

  it('a failed load says so and retries with Try again', async () => {
    const p = props({ status: 'error' });
    await renderWithI18n(<BlockedMembersScreen {...p} />);
    expect(
      screen.getByText("Something went wrong. Your blocked members didn't load."),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('offline (05 §4.1, S-OFF)', () => {
  beforeEach(() => setConnection({ offline: true }));
  afterEach(() => resetConnection());

  it('greys every Unblock and says why once', async () => {
    await renderWithI18n(<BlockedMembersScreen {...props(ready)} />);
    expect(screen.getByRole('button', { name: 'Unblock Karim Haddad' })).toBeDisabled();
    expect(screen.getByText('This needs an internet connection.')).toBeOnTheScreen();
  });
});
