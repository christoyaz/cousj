// First run's About you asked again (05 M06b; 02 S0-124b: faculty and campus are required to finish it; B24). A
// member who closed the app on that page boots as `active`, so Home asks: only a profile that was read and lacks
// one of the two sends the member back.
import { renderHook } from '@testing-library/react-native';
import { useAboutYouRequired } from '../about-you-required';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
let mockState: unknown;
jest.mock('../../profile', () => ({
  useMyProfile: () => ({ state: mockState, retry: jest.fn() }),
}));

const faculty = { code: 'FTEST', name: 'Faculty of Testing' };
const campus = '5b000000-0000-4000-8000-000000000001';
const ready = (profile: object) => ({ kind: 'ready', profile });

beforeEach(() => mockReplace.mockClear());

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
});
