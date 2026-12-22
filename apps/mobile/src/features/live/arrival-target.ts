// B38c app part (04 §6.1): which campus the driver's phone watches for the arrival. The trip says its campus and its
// direction; the campus list says where it is. A trip from the campus has nothing to watch (the server refuses the
// geofence source there), and so has a trip whose campus point cannot be read: the driver's tap is the evidence then.
// The campus's outline is not sent to the app yet: every campus is the 300 m circle round its point (04 §6.1's fallback).
import { getTrip, listCampusPoints, type SupabaseClient } from '@cousj/api-client';
import { CAMPUS_FALLBACK_RADIUS_M, type ArrivalTarget } from './arrival-detector';

type Client = Parameters<typeof getTrip>[0] &
  Parameters<typeof listCampusPoints>[0] &
  SupabaseClient;

export async function readArrivalTarget(
  client: Client,
  tripId: string,
  signal: AbortSignal,
): Promise<ArrivalTarget | null> {
  const trip = await getTrip(client, tripId, signal);
  if (trip.error !== null) return null;
  if (trip.data.relation !== 'driver' || trip.data.direction !== 'to_campus') return null;
  const campusId = trip.data.campus.id;
  const points = await listCampusPoints(client, signal);
  if (points.error !== null) return null;
  const campus = points.data.find((c) => c.id === campusId);
  if (campus === undefined) return null;
  return {
    center: { latitude: campus.at.lat, longitude: campus.at.lng },
    radiusM: CAMPUS_FALLBACK_RADIUS_M,
  };
}
