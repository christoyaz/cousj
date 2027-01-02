// M45's picture (05 M45, review-log X1-8): chosen from the library, cropped square, made 512 x 512, saved as a
// JPEG at 0.8 (which drops EXIF, GPS included), and both cached files deleted once the part is read.
import { pickPhoto } from '../pick';

const mockLaunch = jest.fn();
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (options: unknown) => mockLaunch(options) as unknown,
}));

const mockSteps: unknown[][] = [];
let mockBroken = false;
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string) => {
      mockSteps.push(['manipulate', uri]);
      const context = {
        crop: (box: unknown) => {
          mockSteps.push(['crop', box]);
          return context;
        },
        resize: (size: unknown) => {
          mockSteps.push(['resize', size]);
          return context;
        },
        renderAsync: () =>
          mockBroken
            ? Promise.reject(new Error('broken'))
            : Promise.resolve({
                saveAsync: (options: unknown) => {
                  mockSteps.push(['save', options]);
                  return Promise.resolve({ uri: 'file:///cache/out.jpg' });
                },
              }),
      };
      return context;
    },
  },
}));

const mockDeleted: string[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  Directory: class {
    uri: string;
    constructor(parent: string, name: string) {
      this.uri = `${parent}/${name}/`;
    }
    delete() {
      mockDeleted.push(this.uri);
    }
  },
  File: class {
    uri: string;
    constructor(path: string) {
      this.uri = path;
    }
    bytes() {
      return Promise.resolve(new Uint8Array([0xff, 0xd8, 0xff]));
    }
    delete() {
      mockDeleted.push(this.uri);
    }
  },
}));

const asset = { uri: 'file:///cache/in.jpg', width: 3000, height: 2000 };

beforeEach(() => {
  mockSteps.length = 0;
  mockDeleted.length = 0;
  mockLaunch.mockReset();
  mockLaunch.mockResolvedValue({ canceled: false, assets: [asset] });
});

it('asks for one still picture from the library, cropped square, without its metadata', async () => {
  await pickPhoto();
  expect(mockLaunch).toHaveBeenCalledWith({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    allowsMultipleSelection: false,
    exif: false,
    quality: 1,
  });
});

it('crops the middle square, makes it 512 and saves a JPEG at 0.8', async () => {
  const picked = await pickPhoto();
  expect(mockSteps).toEqual([
    ['manipulate', 'file:///cache/in.jpg'],
    ['crop', { originX: 500, originY: 0, width: 2000, height: 2000 }],
    ['resize', { width: 512, height: 512 }],
    ['save', { format: 'jpeg', compress: 0.8 }],
  ]);
  expect(picked?.part.name).toBe('avatar.jpg');
  expect(picked?.part.type).toBe('image/jpeg');
  await expect(picked?.part.bytes()).resolves.toEqual(new Uint8Array([0xff, 0xd8, 0xff]));
});

it('deletes the picker’s copy and the made file when discarded', async () => {
  const picked = await pickPhoto();
  picked?.discard();
  // The folder too: on Android the crop step leaves a first copy there, with the picture's place in it.
  expect(mockDeleted).toEqual([
    'file:///cache/out.jpg',
    'file:///cache/in.jpg',
    'file:///cache/ImagePicker/',
  ]);
});

it('is null when the member cancels', async () => {
  mockLaunch.mockResolvedValue({ canceled: true, assets: null });
  expect(await pickPhoto()).toBeNull();
  expect(mockSteps).toEqual([]);
});

it('deletes the picker’s copies when the picture cannot be prepared', async () => {
  mockLaunch.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///cache/broken.jpg', width: Number.NaN, height: 1 }],
  });
  mockBroken = true;
  await expect(pickPhoto()).rejects.toThrow('broken');
  mockBroken = false;
  expect(mockDeleted).toEqual(['file:///cache/broken.jpg', 'file:///cache/ImagePicker/']);
});
