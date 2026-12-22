// B38a: the real wiring of Sign out's first step. The shared trip is ended through live-start and the task is stopped
// through live-task, with no network and whatever the first call does.
import { endSharingNow } from '../sign-out-here';
import { endLiveSharing, liveSharingTripId } from '../../live/live-start';
import { stopLiveSharing } from '../../live/live-task';

jest.mock('../../live/live-start', () => ({
  endLiveSharing: jest.fn(() => Promise.resolve()),
  liveSharingTripId: jest.fn(),
}));
jest.mock('../../live/live-task', () => ({ stopLiveSharing: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../lib/supabase', () => ({
  SESSION_STORAGE_KEY: 'sb-cousj-auth-token',
  getSupabase: jest.fn(),
}));
jest.mock('../../../lib/push-native', () => ({ unregisterPush: jest.fn() }));

const tripId = jest.mocked(liveSharingTripId);
const endTrip = jest.mocked(endLiveSharing);
const stopTask = jest.mocked(stopLiveSharing);

beforeEach(() => jest.clearAllMocks());

describe('endSharingNow', () => {
  it('ends the shared trip, then stops the task', async () => {
    tripId.mockReturnValue('trip-1');
    await endSharingNow();
    expect(endTrip).toHaveBeenCalledWith('trip-1');
    expect(stopTask).toHaveBeenCalledTimes(1);
  });

  it('with nothing shared it still stops the task, and ends no trip', async () => {
    tripId.mockReturnValue(undefined);
    await endSharingNow();
    expect(endTrip).not.toHaveBeenCalled();
    expect(stopTask).toHaveBeenCalledTimes(1);
  });

  it('stops the task even when ending the trip fails', async () => {
    tripId.mockReturnValue('trip-1');
    endTrip.mockRejectedValueOnce(new Error('port'));
    await expect(endSharingNow()).rejects.toThrow('port'); // the caller swallows it (sign-out goes on)
    expect(stopTask).toHaveBeenCalledTimes(1);
  });
});
