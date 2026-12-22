// B38c app part (04 §6.1): the campus the phone watches. api-client mocked; no network.
import * as api from '@cousj/api-client';
import { readArrivalTarget } from '../arrival-target';

jest.mock('@cousj/api-client', () => ({ getTrip: jest.fn(), listCampusPoints: jest.fn() }));
const getTrip = api.getTrip as jest.Mock;
const listCampusPoints = api.listCampusPoints as jest.Mock;
const signal = new AbortController().signal;
const client = {} as never;

const trip = (extra: Record<string, unknown> = {}) => ({
  data: { relation: 'driver', direction: 'to_campus', campus: { id: 'c2' }, ...extra },
  error: null,
});
const points = {
  data: [
    { id: 'c1', code: 'CST', shortName: 'CST', at: { lat: 33.8, lng: 35.4 } },
    { id: 'c2', code: 'CSM', shortName: 'CSM', at: { lat: 33.9, lng: 35.5 } },
  ],
  error: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  getTrip.mockResolvedValue(trip());
  listCampusPoints.mockResolvedValue(points);
});

describe('readArrivalTarget', () => {
  it('is the trip campus point with the 300 m fallback circle', async () => {
    expect(await readArrivalTarget(client, 'trip-1', signal)).toEqual({
      center: { latitude: 33.9, longitude: 35.5 },
      radiusM: 300,
    });
    expect(getTrip).toHaveBeenCalledWith(client, 'trip-1', signal);
  });

  it('is nothing for a trip from the campus, and reads no campus list for it', async () => {
    getTrip.mockResolvedValue(trip({ direction: 'from_campus' }));
    expect(await readArrivalTarget(client, 'trip-1', signal)).toBeNull();
    expect(listCampusPoints).not.toHaveBeenCalled();
  });

  it('is nothing for a page that is not the driver', async () => {
    getTrip.mockResolvedValue(trip({ relation: 'passenger' }));
    expect(await readArrivalTarget(client, 'trip-1', signal)).toBeNull();
  });

  it.each([
    [
      'a trip read that fails',
      () => getTrip.mockResolvedValue({ data: null, error: { code: 'network' } }),
    ],
    [
      'a campus list that fails',
      () => listCampusPoints.mockResolvedValue({ data: null, error: { code: 'network' } }),
    ],
    [
      'a campus that is not in the list',
      () => getTrip.mockResolvedValue(trip({ campus: { id: 'c9' } })),
    ],
  ])('is nothing for %s', async (_name, arrange) => {
    arrange();
    expect(await readArrivalTarget(client, 'trip-1', signal)).toBeNull();
  });
});
