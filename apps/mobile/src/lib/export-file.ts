// The export's file on the phone (05 M60): downloaded into the app's cache and handed to the share sheet. iOS says
// when the sheet's activity is over, so the copy goes then. Android answers as soon as the member is back, while the
// app that was chosen may not have read the file yet: the copy stays until the next export, the next visit to the
// page, the next start of the app or a sign-out, whichever comes first.
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const folder = () => new Directory(Paths.cache, 'export');

export function removeExportCopy(): void {
  try {
    const dir = folder();
    if (dir.exists) dir.delete();
  } catch {
    // The cache is the app's own; a file that cannot be removed now is tried again the next time.
  }
}

/** Downloads `link` (already checked by the caller) and opens the share sheet on the file. */
export async function shareExportFile(
  link: string,
  signal: AbortSignal,
): Promise<'opened' | 'failed' | 'cancelled'> {
  removeExportCopy();
  let handedOver = false;
  try {
    // A folder of its own each time: an app allowed to read the last export is not allowed to read this one.
    const dir = new Directory(folder(), String(Date.now()));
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
    handedOver = true;
    return 'opened';
  } catch {
    return signal.aborted ? 'cancelled' : 'failed';
  } finally {
    if (!(handedOver && Platform.OS === 'android')) removeExportCopy();
  }
}
