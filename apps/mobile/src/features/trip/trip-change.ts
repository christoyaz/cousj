// M32's rows from the server's last change (05 M32, S0-111; B36): the departure and the arrival the driver moved, as
// old → new instants, and the passenger's own new pickup time. The server sends no old pickup, so the pickup is the
// new time alone, and only beside a departure, an arrival or a pin that moved, and only on a trip to the campus (a trip from it has no pickup stop to move). The seats and the
// note have no line for a passenger. A new value that is null is no row; an old one that is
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
  const departure = moved(change, 'departure_at');
  const arrival = direction === 'to_campus' ? moved(change, 'latest_arrival_at') : null;
  return {
    departure,
    arrival,
    // The server always sends the seat's current pickup time, so it is a change only beside a time that moved or a
    // moved pin (which re-promises the pickups), or after a change that was changed back.
    pickup:
      direction === 'to_campus' &&
      change.newPickupEtaAt !== null &&
      // Changed back: the edits re-timed the pickups all the same, and no old pickup says whether it moved.
      (isBackToAgreed(change) ||
        departure !== null ||
        arrival !== null ||
        change.fields.some((f) => f.name === 'home_pin_moved_m'))
        ? new Date(change.newPickupEtaAt)
        : null,
  };
}

// The driver moved the trip and moved it back before the passenger looked: the server merges the unread changes per
// field and leaves out each field that ends where it began (migration 20261222740000), so no field is left. Only then
// is every listed value back; one field that is still changed, a time or the seats or the note, is not "back". The
// pickup is not a listed field, so nothing here says that it is where it was.
export function isBackToAgreed(change: TripChange): boolean {
  return change.fields.length === 0;
}
