// M45's picture (05 M45, review-log X1-8): from the system's photo picker only, so no camera and no library
// permission is asked; cropped to its middle square, made 512 x 512 and saved as a JPEG at 0.8. Saving it again
// drops EXIF, GPS included; the server cleans it once more. Never log a uri: a file name can name a person.
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import type { PhotoPart } from '@cousj/api-client';

export const PHOTO_SIDE = 512;

export interface PickedPhoto {
  part: PhotoPart;
  /** Deletes the cached copies; call it once the upload has ended. */
  discard(): void;
}

function remove(uri: string): void {
  try {
    new File(uri).delete();
  } catch {
    // already gone: the cache is the system's to empty
  }
}

/** The picker's own folder: on Android its crop step leaves a first copy there, place and all. */
function removePickerCopies(uri: string): void {
  remove(uri);
  try {
    new Directory(Paths.cache, 'ImagePicker').delete();
  } catch {
    // not there
  }
}

/** null when the member closes the picker. */
export async function pickPhoto(): Promise<PickedPhoto | null> {
  const chosen = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    allowsMultipleSelection: false,
    exif: false,
    quality: 1,
  });
  const asset = chosen.canceled ? undefined : chosen.assets[0];
  if (asset === undefined) return null;
  // The picker's editor does not promise a square (iOS), so the middle square is cut here.
  const side = Math.min(asset.width, asset.height);
  let saved: { uri: string };
  try {
    const image = await ImageManipulator.manipulate(asset.uri)
      .crop({
        originX: Math.floor((asset.width - side) / 2),
        originY: Math.floor((asset.height - side) / 2),
        width: side,
        height: side,
      })
      .resize({ width: PHOTO_SIDE, height: PHOTO_SIDE })
      .renderAsync();
    saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  } catch (error) {
    removePickerCopies(asset.uri);
    throw error;
  }
  const file = new File(saved.uri);
  return {
    part: { name: 'avatar.jpg', type: 'image/jpeg', bytes: () => file.bytes() },
    discard: () => {
      remove(saved.uri);
      removePickerCopies(asset.uri);
    },
  };
}
