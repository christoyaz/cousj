// The export's file on the phone (05 M60): downloaded into the app's cache, handed to the share sheet, and removed
// when the sheet closes. A copy left by an app that was closed meanwhile is removed the next time the page opens.
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const folder = () => new Directory(Paths.cache, 'export');

export function removeExportCopy(): void {
  try {
    const dir = folder();
    if (dir.exists) dir.delete();
  } catch {
    // The cache is the app's own; a file that cannot be removed now is tried again at the next visit.
  }
}

/** Downloads `link` (already checked by the caller) and opens the share sheet on the file. */
export async function shareExportFile(
  link: string,
  signal: AbortSignal,
): Promise<'opened' | 'failed' | 'cancelled'> {
  removeExportCopy();
  try {
    const dir = folder();
    dir.create({ idempotent: true, intermediates: true });
    const file = await File.downloadFileAsync(link, new File(dir, 'cousj-data.zip'), {
      idempotent: true,
      signal,
    });
    if (signal.aborted) return 'cancelled';
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/zip',
      UTI: 'public.zip-archive',
    });
    return 'opened';
  } catch {
    return signal.aborted ? 'cancelled' : 'failed';
  } finally {
    removeExportCopy();
  }
}
