// M70 (05 M70, the board M70-default-android.png; review-log X7-6): the next booked trip as it was saved, for a
// passenger and for a driver, and the Home entry while offline. The quick messages wait for the durable chat queue.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import type { OfflineCard } from '../card';
import { OfflineCardEntry } from '../screens/OfflineCardEntry';
import { OfflineCardRoute } from '../screens/OfflineCardRoute';

const mockPush = jest.fn<undefined, [unknown]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));
let mockOffline = true;
jest.mock('../../../lib/connection', () => ({
  useConnection: () => ({ offline: mockOffline }),
}));
let mockCards: OfflineCard[] = [];
jest.mock('../card-store', () => ({
  // Only the signed-in member's own cards.
  readOfflineCards: (owner: string) => Promise.resolve(owner === 'u1' ? mockCards : []),
}));
let mockOwner: string | null = 'u1';
jest.mock('../owner', () => ({ currentOwner: () => Promise.resolve(mockOwner) }));

const base = {
  tripId: 't1',
  direction: 'to_campus' as const,
  campus: 'CST Mar Roukoz',
  departsAt: '2026-10-12T04:20:00Z',
  latestArrivalAt: '2026-10-12T05:00:00Z',
  savedAt: '2026-10-12T04:02:00Z',
};
const rider: OfflineCard = {
  ...base,
  side: 'riding',
  driverName: 'Karim Haddad',
  pickupLabel: 'Jal el Dib roundabout',
  pickupAt: '2026-10-12T04:41:00Z',
  promisedAt: null,
};

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date('2026-10-12T04:10:00Z'),
    doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
  });
  mockPush.mockClear();
  mockOffline = true;
  mockOwner = 'u1';
  mockCards = [rider];
});

afterEach(() => {
  jest.useRealTimers();
});

async function open() {
  await renderWithI18n(<OfflineCardRoute />);
  await act(async () => {});
}

describe('OfflineCardRoute (M70)', () => {
  it("shows the passenger's ride: pickup range and place, the arrival, the driver", async () => {
    await open();
    expect(screen.getByRole('header', { name: 'Your next ride' })).toBeOnTheScreen();
    expect(screen.getByText(/You're offline\. Saved at 07:02/)).toBeOnTheScreen();
    expect(screen.getByText('Mon 12 Oct · To CST Mar Roukoz')).toBeOnTheScreen();
    expect(screen.getByText(/^Pickup 07:39.{1,2}–.{1,2}07:43$/u)).toBeOnTheScreen();
    expect(screen.getByText('Jal el Dib roundabout')).toBeOnTheScreen();
    expect(screen.getByText('08:00 at CST Mar Roukoz')).toBeOnTheScreen();
    expect(screen.getByText('Karim Haddad')).toBeOnTheScreen();
  });

  it('from campus it says when the car leaves and where the member gets off', async () => {
    mockCards = [{ ...rider, direction: 'from_campus', latestArrivalAt: null }];
    await open();
    expect(screen.getByText('Mon 12 Oct · From CST Mar Roukoz')).toBeOnTheScreen();
    expect(screen.getByText('Leaves 07:20')).toBeOnTheScreen();
    expect(screen.getByText('Drop-off')).toBeOnTheScreen();
    expect(screen.queryByText('Arrives by')).toBeNull();
  });

  it("shows a driver's passengers with their pickups", async () => {
    mockCards = [
      {
        ...base,
        side: 'driving',
        passengers: [
          { name: 'Maya Khoury', pickupLabel: 'Antelias', pickupAt: '2026-10-12T04:30:00Z' },
          { name: 'Rami Saab', pickupLabel: null, pickupAt: null },
        ],
      },
    ];
    await open();
    expect(screen.getByText('Leaves 07:20')).toBeOnTheScreen();
    expect(screen.getByText('Maya Khoury')).toBeOnTheScreen();
    expect(screen.getByText('07:30 · Antelias')).toBeOnTheScreen();
    expect(screen.getByText('Rami Saab')).toBeOnTheScreen();
    // With no time and no place there is no empty line under the name.
    expect(screen.queryByText('')).toBeNull();
  });

  it('says the day a card was saved on when it was not today', async () => {
    mockCards = [{ ...rider, savedAt: '2026-10-11T04:02:00Z' }];
    await open();
    expect(screen.getByText(/Saved on Sun 11 Oct at 07:02/)).toBeOnTheScreen();
  });

  it("from campus a driver's lines are drop-offs", async () => {
    mockCards = [
      {
        ...base,
        direction: 'from_campus',
        side: 'driving',
        passengers: [
          { name: 'Maya Khoury', pickupLabel: 'Antelias', pickupAt: '2026-10-12T04:30:00Z' },
        ],
      },
    ];
    await open();
    expect(screen.getByText('07:30 · Drop-off: Antelias')).toBeOnTheScreen();
  });

  it('moves to the next ride when the first is over, with the network still away', async () => {
    const later = {
      ...rider,
      tripId: 't2',
      departsAt: '2026-10-12T13:00:00Z',
      latestArrivalAt: '2026-10-12T14:00:00Z',
    };
    mockCards = [rider, later];
    await open();
    expect(screen.getByText('Mon 12 Oct · To CST Mar Roukoz')).toBeOnTheScreen();
    expect(screen.getByText('08:00 at CST Mar Roukoz')).toBeOnTheScreen();
    await act(() => jest.advanceTimersByTimeAsync(3 * 3600 * 1000));
    expect(screen.getByText('17:00 at CST Mar Roukoz')).toBeOnTheScreen();
  });

  it('says so when nothing is saved, or nobody is signed in', async () => {
    mockCards = [];
    await open();
    expect(screen.getByText('No ride saved on this phone.')).toBeOnTheScreen();
    await screen.unmount();
    mockCards = [rider];
    mockOwner = null;
    await open();
    expect(screen.queryByText('Karim Haddad')).toBeNull();
  });
});

describe('OfflineCardEntry (Home, offline)', () => {
  it('opens M70 while offline with a saved ride', async () => {
    await renderWithI18n(<OfflineCardEntry />);
    await act(async () => {});
    await fireEvent.press(screen.getByRole('button', { name: /Your next ride/ }));
    expect(mockPush.mock.calls).toEqual([['/offline-card']]);
  });

  it('is not there online, or with nothing saved', async () => {
    mockOffline = false;
    await renderWithI18n(<OfflineCardEntry />);
    await act(async () => {});
    expect(screen.queryByRole('button')).toBeNull();
    await screen.unmount();
    mockOffline = true;
    mockCards = [];
    await renderWithI18n(<OfflineCardEntry />);
    await act(async () => {});
    expect(screen.queryByRole('button')).toBeNull();
  });
});
