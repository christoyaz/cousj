// The Storage REST API of the private bucket fuel-snapshots, with the server's secret key (design 01 §11; B69). Plain
// fetch with the headers of export-sweep's adapter. Only that bucket is named here.

export interface SnapshotOptions {
  url: string;
  key: string;
  fetch: typeof fetch;
  /** The time limit of one call, shorter in a test. */
  timeoutMs?: number;
}

export interface Snapshots {
  /** Stores the page. False when a file of that path was there already, which is then left as it is. */
  store(path: string, body: Uint8Array): Promise<boolean>;
  /** Removes one page; false if the storage did not. */
  remove(path: string): Promise<boolean>;
}

/** Storage answers a file that is there with HTTP 400 and statusCode "409" in the body, or with HTTP 409. */
async function isThere(response: Response): Promise<boolean> {
  if (response.status === 409) return true;
  if (response.status !== 400) return false;
  try {
    return String(((await response.json()) as { statusCode?: unknown }).statusCode) === '409';
  } catch {
    return false;
  }
}

export function restSnapshots(options: SnapshotOptions): Snapshots {
  const base = `${options.url.replace(/\/+$/, '')}/storage/v1/object/fuel-snapshots`;
  const headers: Record<string, string> = {
    apikey: options.key,
    ...(options.key.split('.').length === 3 ? { authorization: `Bearer ${options.key}` } : {}),
  };
  const call = (path: string, init: RequestInit): Promise<Response> =>
    options.fetch(`${base}/${path}`, {
      ...init,
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    });
  return {
    async store(path, body) {
      const response = await call(path, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'text/html', 'x-upsert': 'false' },
        body: body,
      });
      const there = !response.ok && (await isThere(response));
      if (!response.bodyUsed) await response.body?.cancel();
      if (!response.ok && !there) throw new Error(`storage: HTTP ${String(response.status)}`);
      return !there;
    },
    async remove(path) {
      try {
        const response = await call(path, { method: 'DELETE', headers });
        await response.body?.cancel();
        return response.ok;
      } catch {
        return false;
      }
    },
  };
}
