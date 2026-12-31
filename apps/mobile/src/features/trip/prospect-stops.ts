// The stop list of a viewer without a seat (05 P3, S0-95; 08 V-9; DS-11): the trip's two ends and the other riders'
// pickups and drop-offs as the server shows them before acceptance, an area or a point with a locality and nothing
// else (no name, label, time or id). Each such stop is one "Near {locality} (approximate)" row with no time; a point
// (the `snapped` or `exact` settings of visibility.stops_before_acceptance) is drawn as an area too, since it is
// never the rider's own pin. To a campus the departure keeps its time and the campus row has the promise; from a
// campus the list starts at the departure and ends with the last area (the drop-off end is the driver's own).
import type { SearchAreaStop, SearchPointStop } from '@cousj/api-client';
import type { StopEntry } from '../../ui/StopList';

export interface ProspectStopsInput {
  direction: 'to_campus' | 'from_campus';
  departureAt: string;
  latestArrivalAt: string | null;
  campus: string;
  /** The departure's place: the trip's origin end. */
  originLabel: string;
  /** The other riders' stops, in route order, as get_trip and search_trips give them. */
  middle: readonly (SearchAreaStop | SearchPointStop)[];
  /** Said for a stop the server gave no locality for ("the route": "Near the route (approximate)"). */
  unnamedArea: string;
}

export interface ProspectStops {
  entries: StopEntry[];
  /** The riders already in the car: in the `area` setting one row stands for every stop of its cell. */
  booked: number;
  /** To a campus, the driver's fixed promise, shown last. */
  promise?: { campus: string; at: Date };
}

export function prospectStops(input: ProspectStopsInput): ProspectStops {
  const toCampus = input.direction === 'to_campus';
  const entries: StopEntry[] = [
    { kind: 'origin', at: new Date(input.departureAt), place: input.originLabel },
    ...input.middle.map((stop, at): StopEntry => ({
      kind: stop.kind,
      index: at + 1,
      who: 'prospect',
      area: stop.locality ?? input.unnamedArea,
    })),
    ...(toCampus ? [{ kind: 'campus' as const, campus: input.campus }] : []),
  ];
  const booked = input.middle.reduce(
    (sum, stop) => sum + (stop.type === 'area' ? stop.count : 1),
    0,
  );
  return input.latestArrivalAt === null || !toCampus
    ? { entries, booked }
    : { entries, booked, promise: { campus: input.campus, at: new Date(input.latestArrivalAt) } };
}
