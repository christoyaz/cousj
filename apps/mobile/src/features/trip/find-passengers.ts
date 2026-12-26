// M28's plain data (05 M28 as amended by S0-104; 08 V-9): what the driver's map draws and what each sheet row
// says, from the pins usePassengerPins reads. Pure. The map gets only the area, the radius, the time for the
// chip and whether the row is chosen: no name, note or locality (the chip carries the time only), and never a
// point, which the server does not send.
import type { PassengerPin } from '@cousj/api-client';
import { formatTime } from '../../lib/time';
import type { PinArea } from '../../map';

/** The time the passenger needs, in Beirut time: "07:55". */
export function pinTime(pin: PassengerPin): string {
  return formatTime(new Date(pin.neededAt));
}

/** The cheap detour estimate (whole buckets) in whole minutes, at least one: the row says "about". */
export function detourMinutes(estDetourS: number): number {
  return Math.max(1, Math.round(estDetourS / 60));
}

/** The chosen row: the one named, else the first (also when the named one is gone after a read), else none. */
export function selectedPinId(pins: readonly PassengerPin[], chosen: string | null): string | null {
  return (pins.find((p) => p.id === chosen) ?? pins[0])?.id ?? null;
}

/** The areas RouteMap draws, one per pin. The caller memoizes the result: a new array rebuilds every ring. */
export function pinAreas(
  pins: readonly PassengerPin[],
  selected: string | null,
  arriveBy: (time: string) => string = (time) => time,
): PinArea[] {
  return pins.map((p) => ({
    id: p.id,
    centre: { lat: p.area.centre.lat, lng: p.area.centre.lng },
    radiusM: p.area.radiusM,
    label: p.timeKind === 'arrive_by' ? arriveBy(pinTime(p)) : pinTime(p),
    selected: p.id === selected,
  }));
}
