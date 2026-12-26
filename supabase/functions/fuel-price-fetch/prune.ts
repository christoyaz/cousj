// The fuel-snapshots bucket keeps a page for 13 months (design 01 §11; x3-pricing-impact §2.3; B69). A SQL DELETE on
// storage.objects would leave the file on disk (storage.protect_delete), so the pages go through the Storage API, after
// fuel-price-fetch's own run. Only a path that reads {source}/{yyyy-mm-dd}/{sha256}.(html|xls) is ever removed, and
// only when the storage says how old it is. A price row keeps its page's hash after the page is gone.

export const KEEP_MONTHS = 13;
/** A bound on one run, not on retention: the next hour takes the rest. */
export const MAX_PRUNED = 50;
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

export async function prune(storage: PruneStorage, now: number): Promise<Pruned> {
  const cutoff = cutoffOf(now);
  const newestFolder = new Date(cutoff + FOLDER_MARGIN_MS).toISOString().slice(0, 10);
  const pruned: Pruned = { removed: 0, failed: 0 };
  const folders = async (prefix: string, shape: RegExp): Promise<string[]> =>
    (await storage.list(prefix))
      .filter((entry) => entry.folder && shape.test(entry.name))
      .map((entry) => entry.name);
  for (const source of await folders('', SOURCE)) {
    for (const date of await folders(source, DATE)) {
      if (date > newestFolder) continue;
      for (const file of await storage.list(`${source}/${date}`)) {
        if (file.folder || !PAGE.test(file.name) || file.createdAt === null) continue;
        // An unreadable time is NaN, which is never before the cut-off.
        if (!(Date.parse(file.createdAt) < cutoff)) continue;
        if (pruned.removed + pruned.failed >= MAX_PRUNED) return pruned;
        if (await storage.remove(`${source}/${date}/${file.name}`)) pruned.removed += 1;
        else pruned.failed += 1;
      }
    }
  }
  return pruned;
}
