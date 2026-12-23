// The data export's two answers (B43 part 4a; 05 M60; 03 §4.10). get_data_export() says where the caller's
// export stands and when the next may be asked; the export-my-data function answers with the file's state and,
// for a ready one, a signed link. A malformed answer is null, never a partial value. The link must be https with no
// user name or password, at most 2,048 characters, and a signed link of the exports bucket (the path the function
// builds); the app also checks the host against its own API address before it opens the link (05 M60).
import { z } from 'zod';

export type DataExportStatus = 'preparing' | 'ready' | 'expired' | 'failed';

export interface DataExportRow {
  exportId: string;
  status: DataExportStatus;
  requestedAt: string;
  /** Set once the file was stored (a ready or an expired export). */
  readyAt: string | null;
  /** When the stored file stops being offered (a ready or an expired export). */
  expiresAt: string | null;
}

/** get_data_export()'s answer: the caller's export (the latest, or the one named) and when the next may be asked. */
export interface DataExportRead {
  export: DataExportRow | null;
  /** Null when a new export may be asked now. */
  nextAllowedAt: string | null;
}

const instant = z.iso.datetime({ offset: true });

const row = z.object({
  export_id: z.uuid(),
  status: z.enum(['preparing', 'ready', 'expired', 'failed']),
  requested_at: instant,
  ready_at: instant.nullable(),
  expires_at: instant.nullable(),
});

const read = z.object({ export: row.nullable(), next_allowed_at: instant.nullable() });

export function parseDataExportRead(answer: unknown): DataExportRead | null {
  const parsed = read.safeParse(answer);
  if (!parsed.success) return null;
  const e = parsed.data.export;
  if (e !== null && e.status === 'ready' && (e.ready_at === null || e.expires_at === null)) {
    return null;
  }
  return {
    export:
      e === null
        ? null
        : {
            exportId: e.export_id,
            status: e.status,
            requestedAt: e.requested_at,
            readyAt: e.ready_at,
            expiresAt: e.expires_at,
          },
    nextAllowedAt: parsed.data.next_allowed_at,
  };
}

/** The export-my-data function's answer: a ready file with its link (15 minutes), or a failed one. */
export type ExportFile =
  | { status: 'ready'; exportId: string; url: string; urlExpiresAt: string; expiresAt: string }
  | { status: 'failed'; exportId: string };

const SIGNED_PATH = '/storage/v1/object/sign/exports/';

/** An https link without credentials, of the exports bucket's signing path, not absurdly long. */
function isExportLink(link: string): boolean {
  if (link.length > 2048) return false;
  try {
    const url = new URL(link);
    return (
      // The function's own link is already in canonical form: anything WHATWG parsing would rewrite (backslashes,
      // a missing slash, tabs) is read differently by other parsers, so it is refused.
      url.href === link &&
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      url.pathname.startsWith(SIGNED_PATH)
    );
  } catch {
    return false;
  }
}

const file = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ready'),
    export_id: z.uuid(),
    url: z.url({ protocol: /^https$/ }).refine(isExportLink),
    url_expires_at: instant,
    expires_at: instant,
  }),
  z.object({ status: z.literal('failed'), export_id: z.uuid() }),
]);

export function parseExportFile(answer: unknown): ExportFile | null {
  const parsed = file.safeParse(answer);
  if (!parsed.success) return null;
  const f = parsed.data;
  return f.status === 'failed'
    ? { status: 'failed', exportId: f.export_id }
    : {
        status: 'ready',
        exportId: f.export_id,
        url: f.url,
        urlExpiresAt: f.url_expires_at,
        expiresAt: f.expires_at,
      };
}
