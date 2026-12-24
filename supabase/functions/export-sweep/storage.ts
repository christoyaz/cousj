// The Storage REST API of one bucket, with the server's secret key (design 01 §11; B43 part 7; B58's media-sweep
// removes from `avatars`). Plain fetch; the same headers as export-my-data's.
import type { StoredObject, SweepStorage } from './sweep.ts';

export interface StorageOptions {
  url: string;
  key: string;
  fetch?: typeof fetch;
  /** The bucket; export-sweep's own by default. */
  bucket?: string;
}

interface Entry {
  name: string;
  id: string | null;
  created_at: string | null;
}

const PAGE = 100;
/** A bound on the pages read for one folder, so a storage that never ends cannot hold the run. */
const MAX_PAGES = 200;

async function gone(response: Response): Promise<boolean> {
  try {
    const body = (await response.json()) as { statusCode?: unknown };
    return String(body.statusCode) === '404';
  } catch {
    return false;
  }
}

export function restStorage(options: StorageOptions): SweepStorage {
  const fetcher = options.fetch ?? fetch;
  const bucket = options.bucket ?? 'exports';
  const base = `${options.url.replace(/\/+$/, '')}/storage/v1`;
  const headers: Record<string, string> = {
    apikey: options.key,
    ...(options.key.split('.').length === 3 ? { authorization: `Bearer ${options.key}` } : {}),
  };

  async function page(prefix: string, offset: number): Promise<Entry[]> {
    const response = await fetcher(`${base}/object/list/${bucket}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({
        prefix,
        limit: PAGE,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`storage list: HTTP ${String(response.status)}`);
    }
    const body: unknown = await response.json();
    if (!Array.isArray(body)) throw new Error('storage list: not a list');
    return body as Entry[];
  }

  async function all(prefix: string): Promise<Entry[]> {
    const entries: Entry[] = [];
    for (let index = 0; index < MAX_PAGES; index += 1) {
      const got = await page(prefix, index * PAGE);
      entries.push(...got);
      if (got.length < PAGE) return entries;
    }
    throw new Error('storage list: too many pages');
  }

  return {
    async folders() {
      // A folder has no id; a file at the top of the bucket is not an export's and is left alone.
      return (await all('')).filter((entry) => entry.id === null).map((entry) => entry.name);
    },
    async objects(folder) {
      return (await all(folder))
        .filter((entry) => entry.id !== null)
        .map((entry): StoredObject & { name: string } => {
          const created = entry.created_at === null ? Number.NaN : Date.parse(entry.created_at);
          return { name: entry.name, createdAt: Number.isFinite(created) ? created : null };
        });
    },
    async remove(path) {
      const encoded = path.split('/').map(encodeURIComponent).join('/');
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const response = await fetcher(`${base}/object/${bucket}/${encoded}`, {
            method: 'DELETE',
            headers,
            signal: AbortSignal.timeout(30_000),
          });
          if (response.ok || response.status === 404) {
            await response.body?.cancel();
            return true;
          }
          // Storage answers a file that is not there with HTTP 400 and statusCode "404" in the body (seen on the
          // local stack, 22 Dec 2026): already gone, which is what was asked.
          if (response.status === 400 && (await gone(response))) return true;
        } catch {
          // asked again once
        }
      }
      return false;
    },
  };
}
