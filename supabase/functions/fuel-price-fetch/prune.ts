// The fuel-snapshots bucket keeps a page for 13 months (design 01 §11; x3-pricing-impact §2.3; B69). A SQL DELETE on
// storage.objects would leave the file on disk (storage.protect_delete), so the pages go through the Storage API, after
// fuel-price-fetch's own run. Only a path that reads {source}/{yyyy-mm-dd}/{sha256}.(html|xls) is ever removed, and
// only when the storage says how old it is. A price row keeps its page's hash after the page is gone.

export const KEEP_MONTHS = 13;
/** Bounds on one run, not on retention: the next hour takes the rest. */
export const MAX_PRUNED = 50;
/** Failures are counted apart, so a few pages that will not go do not hide the ones after them. */
export const MAX_FAILED = 5;
export const MAX_RUN_MS = 30_000;
/** A page is stored about when its table takes effect: a folder this much after the cut-off is not opened yet. */
const FOLDER_MARGIN_MS = 31 * 86_400_000;

export interface Entry {
  name: string;
  folder: boolean;
  /** As the storage gives it; null for a folder, or when there is none. */
  createdAt: string | null;
}

export interface PruneStorage {
  list(prefix: string): Promise<Entry[]>;
  /** False if the storage did not remove it. */
  remove(path: string): Promise<boolean>;
}

export interface Pruned {
  removed: number;
  failed: number;
}

/** 13 calendar months before `now`; where that month has no such day, its last day, so nothing goes early. */
export function cutoffOf(now: number): number {
  const date = new Date(now);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() - KEEP_MONTHS);
  if (date.getUTCDate() !== day) date.setUTCDate(0);
  return date.getTime();
}

const SOURCE = /^[a-z]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE = /^[0-9a-f]{64}\.(html|xls)$/;

export async function prune(
  storage: PruneStorage,
  now: number,
  clock: () => number = Date.now,
): Promise<Pruned> {
  const started = clock();
  const cutoff = cutoffOf(now);
  const newestOld = new Date(cutoff + FOLDER_MARGIN_MS).toISOString().slice(0, 10);
  const today = new Date(now).toISOString().slice(0, 10);
  const pruned: Pruned = { removed: 0, failed: 0 };
  const folders = async (prefix: string, shape: RegExp): Promise<string[]> =>
    (await storage.list(prefix))
      .filter((entry) => entry.folder && shape.test(entry.name))
      .map((entry) => entry.name);
  for (const source of await folders('', SOURCE)) {
    for (const date of await folders(source, DATE)) {
      // A recent table's folder is not opened. One dated after today is: its date may be a mistyped year.
      if (date > newestOld && date <= today) continue;
      let files: Entry[];
      try {
        files = await storage.list(`${source}/${date}`);
      } catch {
        pruned.failed += 1;
        if (pruned.failed >= MAX_FAILED) return pruned;
        continue;
      }
      for (const file of files) {
        if (file.folder || !PAGE.test(file.name) || file.createdAt === null) continue;
        // An unreadable time is NaN, which is never before the cut-off.
        if (!(Date.parse(file.createdAt) < cutoff)) continue;
        if (pruned.removed >= MAX_PRUNED || pruned.failed >= MAX_FAILED) return pruned;
        if (clock() - started >= MAX_RUN_MS) return pruned;
        if (await storage.remove(`${source}/${date}/${file.name}`)) pruned.removed += 1;
        else pruned.failed += 1;
      }
    }
  }
  return pruned;
}
