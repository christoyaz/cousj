// openLink (05 §19.2 day-02; B38): the place where the Navigate chooser hands a link to the phone. Every build opens
// it with Linking.openURL. Only an e2e build (`extra.e2eBuild`: the e2e profile, or the Android e2e run's development
// build; fictitious data) opens nothing: it records the link, so that a phone flow can read what the app would have
// opened, and an emulator never leaves the app for a browser. A build with no such config is never taken for e2e, so a
// real link is never held back by mistake.
import { Linking } from 'react-native';
import { lastOpenedUrl, openLink, resetOpenedUrl, subscribeOpenedUrl } from './open-link';

let mockE2e: boolean | undefined;
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return mockE2e === undefined
        ? undefined
        : { extra: { appEnv: 'development', e2eBuild: mockE2e } };
    },
  },
}));

const URL_A = 'https://waze.com/ul?ll=33.98000%2C35.62000&navigate=yes&utm_source=cousj';
const URL_B = 'https://www.google.com/maps/dir/?api=1&destination=33.86554%2C35.56346';
let openURL: jest.SpiedFunction<typeof Linking.openURL>;

beforeEach(() => {
  resetOpenedUrl();
  openURL = jest.spyOn(Linking, 'openURL');
  openURL.mockReset();
  openURL.mockResolvedValue(true);
});
afterEach(() => jest.restoreAllMocks());

describe('openLink', () => {
  it('hands the link to the phone in a build that is not an e2e build, and records nothing', async () => {
    mockE2e = false;
    await openLink(URL_A);
    expect(openURL).toHaveBeenCalledWith(URL_A);
    expect(lastOpenedUrl()).toBeUndefined();
  });

  it('opens the link when the build config says nothing, never taking it for the e2e build', async () => {
    mockE2e = undefined;
    await openLink(URL_A);
    expect(openURL).toHaveBeenCalledWith(URL_A);
    expect(lastOpenedUrl()).toBeUndefined();
  });

  it('lets the phone refuse the link, as before', async () => {
    mockE2e = false;
    openURL.mockRejectedValue(new Error('no app'));
    await expect(openLink(URL_A)).rejects.toThrow('no app');
  });

  it('records the link in the e2e build and opens nothing', async () => {
    mockE2e = true;
    await openLink(URL_A);
    expect(openURL).not.toHaveBeenCalled();
    expect(lastOpenedUrl()).toBe(URL_A);
  });

  it('keeps only the newest link and tells a listener each time, until it leaves', async () => {
    mockE2e = true;
    const heard: (string | undefined)[] = [];
    const leave = subscribeOpenedUrl(() => heard.push(lastOpenedUrl()));
    await openLink(URL_A);
    await openLink(URL_B);
    leave();
    await openLink(URL_A);
    expect(heard).toEqual([URL_A, URL_B]);
    expect(lastOpenedUrl()).toBe(URL_A);
  });
});
