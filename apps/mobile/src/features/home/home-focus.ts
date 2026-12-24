// Home's default camera (04 §4.5, rules 1 to 3), decided from three optional reads: the member's recent pins (05 M17's
// Recent list) with the most recent campus (the first row of get_my_recent_campuses), else the phone's last known
// position, only where the location permission was already given, with the nearest campus, else nothing, and the
// camera frames every campus. The camera is set once, when the map opens, so the reads get a short wait
// (HOME_FOCUS_WAIT_MS) and an answer after it is dropped. A refused, malformed or failed read is silent. The points
// kept are the rounded area and the campus; the recent pin and the position are never logged and live in this
// hook's scope only until the answer is built.
import {
  getMyRecentCampuses,
  getMyRecentPins,
  type CampusPoint,
  type RpcResult,
} from '@cousj/api-client';
import type { RecentCampus, RecentPin } from '@cousj/schemas';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import { nearestCampus, roundArea, type HomeFocus } from '../../map';
import { readHomePosition, type HomePosition } from './home-position';

/** How long the map's opening waits for the optional reads. */
export const HOME_FOCUS_WAIT_MS = 2000;

export interface HomeReaders {
  pins: (signal: AbortSignal) => Promise<RpcResult<readonly RecentPin[]>>;
  campuses: (signal: AbortSignal) => Promise<RpcResult<readonly RecentCampus[]>>;
  position: () => Promise<HomePosition>;
}

const READERS: HomeReaders = {
  pins: (signal) => getMyRecentPins(getSupabase(), signal),
  campuses: (signal) => getMyRecentCampuses(getSupabase(), signal),
  position: readHomePosition,
};

export type HomeFocusQuery =
  { status: 'loading' } | { status: 'ready'; focus: HomeFocus | null; position: boolean };

/** Past this (some 50 km), a phone's last position and a campus do not fit one frame at the closest zoom out. */
const FAR_DEG = 0.5;

/** Decides rules 1 to 3; the readers' answers are what was there when the wait ended. */
function decide(
  points: readonly CampusPoint[],
  pins: readonly RecentPin[],
  campuses: readonly RecentCampus[],
  position: HomePosition,
): HomeFocus | null {
  const pin = pins[0]?.point;
  if (pin !== undefined) {
    const recent = points.find((c) => c.id === campuses[0]?.campusId) ?? nearestCampus(pin, points);
    return recent === null ? null : { area: roundArea(pin), campus: recent.at };
  }
  if (position.last !== null) {
    const near = nearestCampus(position.last, points);
    // Abroad, one frame holding the position and a campus would show neither: every campus is framed instead.
    const far =
      near === null ||
      Math.abs(near.at.lat - position.last.lat) > FAR_DEG ||
      Math.abs(near.at.lng - position.last.lng) > FAR_DEG;
    return far ? null : { area: roundArea(position.last), campus: near.at };
  }
  return null;
}

/** Reads once, when the campus points first arrive (`points` is null until then). */
export function useHomeFocus(
  points: readonly CampusPoint[] | null,
  readers: HomeReaders = READERS,
): HomeFocusQuery {
  const [query, setQuery] = useState<HomeFocusQuery>({ status: 'loading' });
  // The reads start once: what changes on a later render (a new array of the same points) is not a reason to ask again.
  const given = useRef({ points, readers });
  useEffect(() => {
    given.current = { points, readers };
  });
  const ready = points !== null;
  useEffect(() => {
    if (!ready) return undefined;
    const { readers: read } = given.current;
    let live = true;
    const controller = new AbortController();
    let pins: readonly RecentPin[] = [];
    let campuses: readonly RecentCampus[] = [];
    let position: HomePosition = { granted: false, last: null };
    // Each read keeps its answer when it comes; a failure of any kind leaves the empty answer.
    const reads = [
      read.pins(controller.signal).then((r) => {
        if (r.error === null) pins = r.data;
      }),
      read.campuses(controller.signal).then((r) => {
        if (r.error === null) campuses = r.data;
      }),
      read.position().then((p) => {
        position = p;
      }),
    ].map((read) => read.catch(() => undefined));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, HOME_FOCUS_WAIT_MS);
    });
    void Promise.race([Promise.all(reads), limit]).then(() => {
      clearTimeout(timer);
      controller.abort();
      if (!live) return;
      setQuery({
        status: 'ready',
        focus: decide(given.current.points ?? [], pins, campuses, position),
        position: position.granted,
      });
    });
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [ready]);
  return query;
}
