// export-sweep's work (design 01 §11, 02 §10.1, 08 §20.7; B43 part 7): the nightly privacy-retention job wakes this
// function after its steps. Every file of the exports bucket that belongs to no ready export is removed through the
// Storage API (a SQL DELETE on storage.objects is refused by storage.protect_delete, and would leave the file on
// disk). Nothing else is removed: a file of an export that is ready and not due (svc.export_sweep_keep lists them), a
// file under an hour old (export-my-data stores the file a moment before it marks the export ready, and a build may
// take 15 minutes), a file whose age is unknown. One run removes at most MAX_REMOVALS files; the rest wait for the next
// night. Paths hold member ids: they are never logged.

/** A build is within 15 minutes (private.export_build_window); a file younger than an hour may belong to one. */
export const YOUNG_MS = 3_600_000;
/** A bound on one run, not on retention: the next night takes the rest. */
export const MAX_REMOVALS = 500;

export interface StoredObject {
  /** When the file was stored, in ms since the epoch; null when the storage gave none. */
  createdAt: number | null;
}

export interface SweepStorage {
  /** The top-level folders of the bucket (one for each member). */
  folders(): Promise<string[]>;
  /** The files directly in a folder. */
  objects(folder: string): Promise<(StoredObject & { name: string })[]>;
  /** Removes one file; a file that is already gone counts as removed. False if the storage failed. */
  remove(path: string): Promise<boolean>;
}

export interface SweepDeps {
  keep: () => Promise<string[]>;
  storage: SweepStorage;
  now: () => number;
}

export interface SweepSummary {
  listed: number;
  kept: number;
  young: number;
  removed: number;
  failed: number;
  capped: boolean;
}

/** One safe path segment: something to put in a URL between two slashes. */
const segment = (value: string): boolean =>
  value !== '' &&
  value !== '.' &&
  value !== '..' &&
  !value.includes('/') &&
  !value.includes('\\') &&
  ![...value].some((character) => character.charCodeAt(0) < 32);

export async function sweepExports(deps: SweepDeps): Promise<SweepSummary> {
  const list = await deps.keep();
  // A keep list that cannot be read as a list of paths must never read as "keep nothing".
  if (!Array.isArray(list) || list.some((path) => typeof path !== 'string')) {
    throw new Error('the keep list is not a list of paths');
  }
  const keep = new Set(list);
  const now = deps.now();
  const summary: SweepSummary = {
    listed: 0,
    kept: 0,
    young: 0,
    removed: 0,
    failed: 0,
    capped: false,
  };
  for (const folder of await deps.storage.folders()) {
    if (!segment(folder)) continue;
    let objects: Awaited<ReturnType<SweepStorage['objects']>>;
    try {
      objects = await deps.storage.objects(folder);
    } catch {
      // One folder that cannot be read must not stop the others; the next run reads it again.
      summary.failed += 1;
      continue;
    }
    for (const object of objects) {
      if (!segment(object.name)) continue;
      const path = `${folder}/${object.name}`;
      summary.listed += 1;
      if (keep.has(path)) {
        summary.kept += 1;
        continue;
      }
      if (object.createdAt === null || now - object.createdAt < YOUNG_MS) {
        summary.young += 1;
        continue;
      }
      if (summary.removed >= MAX_REMOVALS) {
        summary.capped = true;
        return summary;
      }
      if (await deps.storage.remove(path)) summary.removed += 1;
      else summary.failed += 1;
    }
  }
  return summary;
}
