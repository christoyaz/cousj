// M70 (05 M70, the board M70-default-android.png; review-log X7-6): the next booked trip as it was saved, for a
// passenger and for a driver, the quick messages to the driver, and the Home entry while offline.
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
const mockQueue = jest.fn<Promise<'sent' | 'waiting' | 'failed'>, unknown[]>();
jest.mock('../../chat/waiting-sends', () => ({
  queueQuickReply: (...args: unknown[]) => mockQueue(...args),
}));
let mockCards: OfflineCard[] = [];
jest.mock('../card-store', () => ({
  readSettledCards: () => Promise.resolve(mockCards),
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
  mockQueue.mockReset();
  mockQueue.mockResolvedValue('waiting');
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
    expect(screen.getByText(/Saved at Sun 11 Oct, 07:02/)).toBeOnTheScreen();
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

describe('quick messages to the driver (M70)', () => {
  const chatting: OfflineCard = { ...rider, conversationId: 'c1' };

  it('offers the first three quick replies, and queues the one tapped', async () => {
    mockCards = [chatting];
    await open();
    expect(screen.getByText('Quick message to Karim Haddad')).toBeOnTheScreen();
    expect(screen.getByText(/go out when you're back online/)).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: /pickup|late|way/i })).toHaveLength(3);
    await fireEvent.press(screen.getByRole('button', { name: 'On my way' }));
    expect(mockQueue).toHaveBeenCalledWith('c1', 't1', 'on_my_way');
    expect(screen.getByText("“On my way” goes out when you're back online.")).toBeOnTheScreen();
  });

  it('says so once it is sent, or if it could not be', async () => {
    mockCards = [chatting];
    mockOffline = false;
    mockQueue.mockResolvedValueOnce('sent').mockResolvedValueOnce('failed');
    await open();
    expect(screen.queryByText(/go out when you're back online/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'On my way' }));
    expect(screen.getByText('“On my way” was sent.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '5 min late' }));
    expect(screen.getByText("“5 min late” couldn't be sent.")).toBeOnTheScreen();
  });

  it('shows none with no chat, before the hour before the ride, or to the driver', async () => {
    await open();
    expect(screen.queryByTestId('quick-replies')).toBeNull();
    jest.setSystemTime(new Date('2026-10-12T02:00:00Z'));
    mockCards = [chatting];
    await screen.unmount();
    await open();
    expect(screen.queryByTestId('quick-replies')).toBeNull();
  });
});
