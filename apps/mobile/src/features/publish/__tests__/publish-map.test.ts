// M20's route map as plain data (05 M20 "a small map of the route before any passenger"; B28): the quote's route
// piece, the driver's start on a trip to the campus, the campus; never a stop, since no passenger is on the trip.
import { publishRouteMap } from '../publish-map';

// Google's reference polyline: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453).
const ROUTE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
const PLACE = { label: 'Zouk Mosbeh, main road', lat: 33.97512, lng: 35.61234 };
const CAMPUS = { code: 'CST', at: { lat: 33.98, lng: 35.62 } };

describe('publishRouteMap', () => {
  it('draws the route, the start and the campus for a trip to the campus', () => {
    const data = publishRouteMap({
      direction: 'to_campus',
      place: PLACE,
      route: ROUTE,
      campus: CAMPUS,
    });
    expect(data).toEqual({
      parts: [
        [
          { lat: 38.5, lng: -120.2 },
          { lat: 40.7, lng: -120.95 },
          { lat: 43.252, lng: -126.453 },
        ],
      ],
      departure: { lat: 33.97512, lng: 35.61234 },
      stops: [],
      campus: { at: { lat: 33.98, lng: 35.62 }, code: 'CST' },
    });
  });

  it('has no start marker on a trip from the campus: the route and the campus only', () => {
    const data = publishRouteMap({
      direction: 'from_campus',
      place: PLACE,
      route: ROUTE,
      campus: CAMPUS,
    });
    expect(data?.departure).toBeUndefined();
    expect(data?.parts).toHaveLength(1);
    expect(data?.stops).toEqual([]);
  });

  it('keeps the ends and no line while the quote has no route, or one that does not decode', () => {
    for (const route of [null, '!!not a polyline!!']) {
      const data = publishRouteMap({ direction: 'to_campus', place: PLACE, route, campus: CAMPUS });
      expect(data?.parts).toEqual([]);
      expect(data?.campus.code).toBe('CST');
    }
  });

  it('draws nothing while the campus has no point or the form has no start', () => {
    expect(
      publishRouteMap({ direction: 'to_campus', place: PLACE, route: ROUTE, campus: undefined }),
    ).toBeNull();
    expect(
      publishRouteMap({ direction: 'to_campus', place: null, route: ROUTE, campus: CAMPUS }),
    ).toBeNull();
  });
});
