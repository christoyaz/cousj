// ops-health's host side (design 01 §14.5; B17): the two facts only the host knows. The backup job leaves two
// small files in the status folder (`$COUSJ_DATA_DIR/status`, mounted read-only at COUSJ_STATUS_DIR):
//   backup_ok  one UTC time, written last, only when a backup and its retention succeeded
//   disk       a UTC time and the percentage of the data disk in use, written at the start of every backup
// A file is read by its fixed name and parsed strictly: a line that is not exactly the shape is a null. The
// content is never logged or echoed. With no folder configured (local, CI) the host is not monitored.
// OSRM (04 §3.1): one short route between two fixed public points in Jounieh, to see that the engine answers.
import type { OsrmPin } from '../_shared/osrm.ts';
import type { LngLat } from '../_shared/geo.ts';
import type { HostReading } from './health.ts';

const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** The one UTC time of a file, or null when the file is anything else. */
export function parseStamp(text: string): string | null {
  const line = text.endsWith('\n') ? text.slice(0, -1) : text;
  return STAMP.test(line) && Number.isFinite(Date.parse(line)) ? line : null;
}

/** `<UTC time> <whole percentage 0-100>`, or null. */
export function parseDisk(text: string): { at: string; pct: number } | null {
  const line = text.endsWith('\n') ? text.slice(0, -1) : text;
  const match = /^(\S+) (\d{1,3})$/.exec(line);
  if (!match) return null;
  const at = parseStamp(match[1]!);
  const pct = Number(match[2]);
  return at !== null && pct >= 0 && pct <= 100 ? { at, pct } : null;
}

export type ReadText = (path: string) => Promise<string>;

/** undefined: no folder configured, so the host is not monitored. A file that cannot be read is a null. */
export async function readHostStatus(
  folder: string | undefined,
  read: ReadText,
): Promise<HostReading | undefined> {
  if (folder === undefined || folder === '') return undefined;
  const base = folder.replace(/\/+$/, '');
  const text = async (name: string): Promise<string | null> => {
    try {
      return await read(`${base}/${name}`);
    } catch {
      return null;
    }
  };
  const [backup, disk] = await Promise.all([text('backup_ok'), text('disk')]);
  const parsedDisk = disk === null ? null : parseDisk(disk);
  return {
    backup_at: backup === null ? null : parseStamp(backup),
    disk_at: parsedDisk?.at ?? null,
    disk_used_pct: parsedDisk?.pct ?? null,
  };
}

// Kaslik (the 04 §3.3 example pin) to the pickup centre of the same example, about 3 km apart by road.
const FROM: LngLat = [35.6195, 33.979];
const TO: LngLat = [35.6044, 33.9561];
const MIN_M = 1_000;
const MAX_M = 15_000;

/**
 * null: OSRM is not deployed (no OSRM_URL). true: it answered a route of a plausible length. false: it did not
 * answer, or answered nonsense. A liveness check, not CI's golden routes (04 §3.9, 09 routing-smoke).
 */
export async function probeOsrm(osrm: Pick<OsrmPin, 'drive'> | undefined): Promise<boolean | null> {
  if (osrm === undefined) return null;
  try {
    const route = await osrm.drive([FROM, TO]);
    return route.distanceM >= MIN_M && route.distanceM <= MAX_M && route.durationS > 0;
  } catch {
    return false;
  }
}
