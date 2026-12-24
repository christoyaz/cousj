// First run's About you asked again (05 M06b; 02 S0-124b: faculty and campus are required to finish it; B24). A
// member who closed the app on that page boots as `active`, so Home asks: only a profile that was read and lacks
// one of the two sends the member back.
import { renderHook } from '@testing-library/react-native';
import { useAboutYouRequired } from '../about-you-required';

const mockReplace = jest.fn();
// Home's focus: the effect runs while the screen is in front, as expo-router's does.
let mockFocused = true;
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => void) => {
      useEffect(() => {
        if (mockFocused) effect();
      });
    },
  };
});
const mockRouter = { replace: mockReplace };
let mockState: unknown;
// The boot gate's state (B24): Home is mounted under M01's splash and under the gate's redirect too.
let mockBoot: unknown;
jest.mock('../../boot', () => ({ useBoot: () => ({ state: mockBoot, retry: jest.fn() }) }));
let mockFaculties: unknown;
jest.mock('../../profile', () => ({
  useMyProfile: () => ({ state: mockState, retry: jest.fn() }),
  useFaculties: () => ({ query: mockFaculties, retry: jest.fn() }),
}));

const faculty = { code: 'FTEST', name: 'Faculty of Testing' };
const campus = '5b000000-0000-4000-8000-000000000001';
const ready = (profile: object) => ({ kind: 'ready', profile });

beforeEach(() => {
  mockReplace.mockClear();
  mockFocused = true;
  mockBoot = { kind: 'active', offline: false };
  mockFaculties = { status: 'ready', faculties: [faculty] };
});

describe('useAboutYouRequired', () => {
  it.each([
    ['no faculty', { faculty: null, homeCampusId: campus }],
    ['no campus', { faculty, homeCampusId: null }],
    ['neither', { faculty: null, homeCampusId: null }],
  ])('sends a member with %s to About you', async (_, profile) => {
    mockState = ready(profile);
    await renderHook(() => useAboutYouRequired());
    expect(mockReplace).toHaveBeenCalledWith('/about-you');
  });

  it.each([
    ['is still running', null],
    ['says Before you start is not finished', { kind: 'needsOnboarding', offline: false }],
  ])('asks nothing while the boot %s, then asks once the member is active', async (_, boot) => {
    mockState = ready({ faculty: null, homeCampusId: null });
    mockBoot = boot;
    const hook = await renderHook(() => useAboutYouRequired());
    expect(mockReplace).not.toHaveBeenCalled();
    mockBoot = { kind: 'active', offline: false };
    await hook.rerender({});
    expect(mockReplace).toHaveBeenCalledWith('/about-you');
  });

  it('asks once, however often the screen draws', async () => {
    mockState = ready({ faculty: null, homeCampusId: null });
    const hook = await renderHook(() => useAboutYouRequired());
    mockState = ready({ faculty: null, homeCampusId: null });
    await hook.rerender({});
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['holds both', ready({ faculty, homeCampusId: campus })],
    ['is still being read', { kind: 'loading' }],
    ['cannot be read', { kind: 'error' }],
  ])('leaves a member whose profile %s on the screen', async (_, state) => {
    mockState = state;
    await renderHook(() => useAboutYouRequired());
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each([
    ['has no faculty to offer', { status: 'ready', faculties: [] }],
    ['is still being read', { status: 'loading' }],
    ['cannot be read', { status: 'failed' }],
  ])(
    'leaves the member on Home when the faculty list %s: About you could not be finished',
    async (_, list) => {
      mockState = ready({ faculty: null, homeCampusId: null });
      mockFaculties = list;
      await renderHook(() => useAboutYouRequired());
      expect(mockReplace).not.toHaveBeenCalled();
    },
  );

  it('waits until Home is in front, so a screen opened meanwhile stays', async () => {
    mockState = ready({ faculty: null, homeCampusId: null });
    mockFocused = false;
    const hook = await renderHook(() => useAboutYouRequired());
    expect(mockReplace).not.toHaveBeenCalled();
    mockFocused = true;
    await hook.rerender({});
    expect(mockReplace).toHaveBeenCalledWith('/about-you');
  });

  it('leaves alone a member who clears the faculty in Edit profile after Home saw both', async () => {
    mockState = ready({ faculty, homeCampusId: campus });
    const hook = await renderHook(() => useAboutYouRequired());
    mockState = ready({ faculty: null, homeCampusId: campus });
    await hook.rerender({});
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
