// M32's rows from the server's last change (05 M32, S0-111; B36): the departure and the arrival the driver moved, as
// old → new instants, and the passenger's own new pickup time. The server sends no old pickup, so the pickup is the
// new time alone, and only on a trip to the campus (a trip from it has no pickup stop to move). The seats, the note
// and the driver's own pin have no line for a passenger. A new value that is null is no row; an old one that is
// null leaves the new value alone.
import type { TripChange } from '@cousj/api-client';

export interface MovedTime {
  old: Date | null;
  new: Date;
}

export interface ChangeRows {
  departure: MovedTime | null;
  arrival: MovedTime | null;
  pickup: Date | null;
}

function moved(change: TripChange, name: 'departure_at' | 'latest_arrival_at'): MovedTime | null {
  const field = change.fields.find((f) => f.name === name);
  if (field === undefined || field.new === null) return null;
  return { old: field.old === null ? null : new Date(field.old), new: new Date(field.new) };
}

export function changeRows(change: TripChange, direction: 'to_campus' | 'from_campus'): ChangeRows {
  return {
    departure: moved(change, 'departure_at'),
    arrival: direction === 'to_campus' ? moved(change, 'latest_arrival_at') : null,
    pickup:
      direction === 'to_campus' && change.newPickupEtaAt !== null
        ? new Date(change.newPickupEtaAt)
        : null,
  };
}
