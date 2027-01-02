// M44's route (05 M44, §3.2 `(app)/profile/edit`; B26): it loads the member's own profile (useMyProfile) and
// the faculties (useFaculties), shows EditProfileScreen under a bar with Back and "Edit profile", and Save in
// the action bar: update_my_profile with the chosen faculty and the unchanged home campus (the RPC writes
// both; a null clears). Save waits for a change; while it runs it is busy; a refusal is a snackbar with its
// line and the page stays; success goes back, M15 already holding the saved profile. The hooks are fakes.
import type { Faculty } from '@cousj/api-client';
import type { MyProfile } from '@cousj/schemas';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { resetConnection, setConnection } from '../../../lib/connection';
import type { CampusesQuery } from '../../campuses';
import { putPinResult, takePinResult } from '../../../lib/pin-result';
import type { AppError } from '../../../lib/errors';
import type { FacultiesQuery } from '../profile-reads-queries';
import type { MyProfileQuery, MyProfileState, SaveMyProfile } from '../queries';
import { EditProfileRoute } from '../screens/EditProfileRoute';

const CAMPUS = 'a2800000-0000-4000-8000-000000000001';
const MAYA: MyProfile = {
  id: '5b000000-0000-4000-8000-000000000001',
  firstName: 'Maya',
  lastName: 'Khoury',
  email: 'maya.khoury@net.demo.usj.test',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  homeCampusId: CAMPUS,
  isDemo: false,
  hasPhoto: false,
};
const OTHER_CAMPUS = 'a2800000-0000-4000-8000-000000000002';
const CAMPUSES = [
  { id: CAMPUS, name: 'Campus of Testing' },
  { id: OTHER_CAMPUS, name: 'Campus of Fixtures' },
];
const FACULTIES: readonly Faculty[] = [
  { code: 'FTEST', name: 'Faculty of Testing', kind: 'faculty', campusId: null },
  { code: 'SFIX', name: 'School of Fixtures', kind: 'school', campusId: null },
];

const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => mockRouter,
  // There is no navigator here: a focus is the page being drawn.
  useFocusEffect: (effect: () => void) => {
    mockFocus = effect;
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]);
  },
}));

// The home point (02 S0-124b) and the campus its picker checks it against.
let mockFocus: (() => void) | null = null;
const mockSaveHome = jest.fn<Promise<boolean>, [unknown]>();
const mockSetPinStart = jest.fn<undefined, [string, unknown]>();
let mockHome: unknown = { status: 'loading' };
jest.mock('../../pin', () => ({
  useMyHomePoint: () => ({ query: mockHome, busy: false, save: mockSaveHome }),
  setPinStart: (purpose: string, point: unknown) => mockSetPinStart(purpose, point),
}));
const mockRetryProfile = jest.fn();
const mockRetryFaculties = jest.fn();
let mockProfile: MyProfileState = { kind: 'ready', profile: MAYA };
let mockFaculties: FacultiesQuery = { status: 'ready', faculties: FACULTIES };
let mockSave: SaveMyProfile = { busy: false, error: null, save: jest.fn() };
const mockPhotoChanged = jest.fn();
jest.mock('../queries', () => ({
  profilePhotoChanged: (...args: unknown[]) => mockPhotoChanged(...args) as unknown,
  useMyProfile: (): MyProfileQuery => ({ state: mockProfile, retry: mockRetryProfile }),
  useSaveMyProfile: () => mockSave,
}));
jest.mock('../profile-reads-queries', () => ({
  useFaculties: () => ({ query: mockFaculties, retry: mockRetryFaculties }),
}));

const mockRetryCampuses = jest.fn();
let mockCampuses: unknown = { status: 'ready', campuses: CAMPUSES };
jest.mock('../../campuses', () => ({
  useActiveCampuses: () => ({ query: mockCampuses as CampusesQuery, retry: mockRetryCampuses }),
}));

// The photo (B58; 05 M45): its switch, its calls and its link.
let mockPhotos: 'on' | 'off' = 'off';
jest.mock('../../../lib/feature-flags', () => ({
  useFeatureFlag: () => ({ state: mockPhotos, retry: jest.fn() }),
}));
const mockChoose = jest.fn<Promise<string>, []>();
const mockRemovePhoto = jest.fn<Promise<string>, []>();
let mockPhotoError: AppError | null = null;
jest.mock('../../photo', () => ({
  ...jest.requireActual<object>('../../photo/screens/PhotoSheet'),
  usePhotoLink: () => null,
  usePhotoWrites: () => ({
    busy: false,
    error: mockPhotoError,
    choose: mockChoose,
    remove: mockRemovePhoto,
  }),
}));
jest.mock('../../../ui/ModalSheet', () => ({
  ModalSheet: ({ visible, children }: { visible: boolean; children: unknown }) =>
    visible ? children : null,
}));

let mockCars: unknown = { status: 'off' };
jest.mock('../../vehicles', () => ({
  ...jest.requireActual<object>('../../vehicles'),
  useMyVehicles: () => ({ state: mockCars, retry: jest.fn() }),
}));

const save = jest.fn<Promise<MyProfile | null>, [unknown]>();

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  mockRouter.canGoBack.mockReturnValue(true);
  mockProfile = { kind: 'ready', profile: MAYA };
  mockFaculties = { status: 'ready', faculties: FACULTIES };
  mockCampuses = { status: 'ready', campuses: CAMPUSES };
  resetConnection();
  save.mockResolvedValue(MAYA);
  mockSave = { busy: false, error: null, save };
  mockHome = { status: 'loading' };
  mockCars = { status: 'off' };
  mockPhotos = 'off';
  mockPhotoError = null;
  mockChoose.mockResolvedValue('saved');
  mockRemovePhoto.mockResolvedValue('removed');
  mockSaveHome.mockResolvedValue(true);
});

// The page has two drop-down fields; a field's radios are in its sheet, which a choice closes.
const openList = (which: 'faculty' | 'campus') =>
  fireEvent.press(screen.getByTestId(`profile-edit-${which}-field`));
const close = () => fireEvent.press(screen.getByRole('button', { name: 'Close' }));
async function pick(which: 'faculty' | 'campus', name: string) {
  await openList(which);
  await fireEvent.press(screen.getByRole('radio', { name }));
}
const holds = (title: 'Faculty' | 'Campus', name: string) =>
  screen.getByRole('button', { name: `${title}, ${name}` });
const saveButton = () => screen.getByRole('button', { name: 'Save' });

describe('EditProfileRoute: M44', () => {
  it('shows the bar, the read-only name and e-mail, and the faculty as it is', async () => {
    await renderWithI18n(<EditProfileRoute />);
    expect(screen.getByRole('header', { name: 'Edit profile' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Full name, Maya Khoury')).toBeOnTheScreen();
    expect(screen.getByLabelText('USJ e-mail, maya.khoury@net.demo.usj.test')).toBeOnTheScreen();
    expect(holds('Faculty', 'Faculty of Testing')).toBeOnTheScreen();
    await openList('faculty');
    expect(
      screen.getByRole('radio', { name: 'Faculty of Testing', checked: true }),
    ).toBeOnTheScreen();
    await close();
    expect(screen.queryByRole('button', { name: /Home/u })).toBeNull();
  });

  it('Back goes back, or to the index when the page was opened first', async () => {
    await renderWithI18n(<EditProfileRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValue(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('Save is disabled until the faculty changes, and enabled again as it returns, not sent', async () => {
    await renderWithI18n(<EditProfileRoute />);
    expect(saveButton()).toBeDisabled();
    await pick('faculty', 'School of Fixtures');
    expect(saveButton()).toBeEnabled();
    await pick('faculty', 'Faculty of Testing');
    expect(saveButton()).toBeDisabled();
  });

  it('Save sends the chosen faculty with the unchanged home campus, then goes back', async () => {
    await renderWithI18n(<EditProfileRoute />);
    await pick('faculty', 'School of Fixtures');
    await fireEvent.press(saveButton());
    expect(save).toHaveBeenCalledWith({ facultyCode: 'SFIX', homeCampusId: CAMPUS });
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('offers no way to clear the faculty (02 S0-124b: it is required)', async () => {
    await renderWithI18n(<EditProfileRoute />);
    await openList('faculty');
    expect(screen.getByRole('radio', { name: 'Faculty of Testing' })).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { name: 'None' })).toBeNull();
  });

  it('a member with no faculty stored opens the page with nothing checked and can choose one', async () => {
    mockProfile = { kind: 'ready', profile: { ...MAYA, faculty: null } };
    await renderWithI18n(<EditProfileRoute />);
    await openList('faculty');
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
    expect(screen.getByRole('radio', { name: 'School of Fixtures' })).toBeOnTheScreen();
    expect(screen.getByTestId('profile-edit-faculty-SFIX')).toBeOnTheScreen();
  });

  it('a member with no faculty and no campus can add one', async () => {
    mockProfile = { kind: 'ready', profile: { ...MAYA, faculty: null, homeCampusId: null } };
    await renderWithI18n(<EditProfileRoute />);
    for (const which of ['faculty', 'campus'] as const) {
      await openList(which);
      expect(screen.queryByRole('radio', { checked: true })).toBeNull();
      await close();
    }
    await pick('faculty', 'Faculty of Testing');
    await fireEvent.press(saveButton());
    expect(save).toHaveBeenCalledWith({ facultyCode: 'FTEST', homeCampusId: null });
  });

  it('a refusal is a snackbar with its line, and the page stays', async () => {
    const refused: AppError = { code: 'invalid_input', params: {} };
    save.mockResolvedValue(null);
    // The hook holds the refusal once Save answers null (a fake cannot change its own state).
    mockSave = { busy: false, error: refused, save };
    await renderWithI18n(<EditProfileRoute />);
    await pick('faculty', 'School of Fixtures');
    await fireEvent.press(saveButton());
    expect(
      screen.getByText("Something here isn't valid. Check it and try again."),
    ).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(holds('Faculty', 'School of Fixtures')).toBeOnTheScreen();
  });

  it('while Save runs it is busy', async () => {
    mockSave = { busy: true, error: null, save };
    await renderWithI18n(<EditProfileRoute />);
    expect(saveButton()).toBeBusy();
  });

  it('while the profile loads: the placeholder and no Save; a failed read is S-ERR with Try again', async () => {
    jest.useFakeTimers();
    mockProfile = { kind: 'loading' };
    await renderWithI18n(<EditProfileRoute />);
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });
    expect(screen.getByTestId('profile-edit-loading')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    mockProfile = { kind: 'error', error: { code: 'network', params: {} }, retrying: false };
    await screen.unmount();
    await renderWithI18n(<EditProfileRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetryProfile).toHaveBeenCalledTimes(1);
  });

  it('the faculties still loading or failed: no field, Save disabled; Try again reads them again', async () => {
    mockFaculties = { status: 'loading' };
    await renderWithI18n(<EditProfileRoute />);
    expect(screen.queryByTestId('profile-edit-faculty-field')).toBeNull();
    expect(saveButton()).toBeDisabled();
    mockFaculties = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    await screen.unmount();
    await renderWithI18n(<EditProfileRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetryFaculties).toHaveBeenCalledTimes(1);
  });

  it('a failed profile read and a failed faculty list each have Get help, which opens M67 (B26)', async () => {
    mockProfile = { kind: 'error', error: { code: 'network', params: {} }, retrying: false };
    await renderWithI18n(<EditProfileRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/help');
    mockRouter.push.mockClear();
    mockProfile = { kind: 'ready', profile: MAYA };
    mockFaculties = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    await screen.unmount();
    await renderWithI18n(<EditProfileRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/help');
  });

  it('shows the campus as a required choice, and saves the new one with the same faculty', async () => {
    await renderWithI18n(<EditProfileRoute />);
    expect(holds('Campus', 'Campus of Testing')).toBeOnTheScreen();
    expect(screen.getByText('Only you see your campus.')).toBeOnTheScreen();
    await openList('campus');
    expect(
      screen.getByRole('radio', { name: 'Campus of Testing', checked: true }),
    ).toBeOnTheScreen();
    await close();
    await pick('campus', 'Campus of Fixtures');
    await fireEvent.press(saveButton());
    expect(save).toHaveBeenCalledWith({ facultyCode: 'FTEST', homeCampusId: OTHER_CAMPUS });
  });

  it('the campuses still loading or failed: no campus field, Save waits; Try again reads them again', async () => {
    mockCampuses = { status: 'loading' };
    await renderWithI18n(<EditProfileRoute />);
    expect(screen.queryByTestId('profile-edit-campus-field')).toBeNull();
    await pick('faculty', 'School of Fixtures');
    expect(saveButton()).toBeDisabled();
    mockCampuses = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    await screen.unmount();
    await renderWithI18n(<EditProfileRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetryCampuses).toHaveBeenCalledTimes(1);
  });

  it('offline: the strip shows and Save waits (05 S-OFF)', async () => {
    setConnection({ offline: true });
    await renderWithI18n(<EditProfileRoute />);
    expect(screen.getByText("You're offline.")).toBeOnTheScreen();
    await pick('faculty', 'School of Fixtures');
    expect(saveButton()).toBeDisabled();
  });

  it('says on each locked field that the USJ account holds it (a11y annotations M44)', async () => {
    await renderWithI18n(<EditProfileRoute />);
    for (const label of ['Full name, Maya Khoury', 'USJ e-mail, maya.khoury@net.demo.usj.test']) {
      expect(screen.getByLabelText(label)).toHaveProp(
        'accessibilityHint',
        'Locked to your USJ account',
      );
    }
  });
});

describe('EditProfileRoute: the home point (02 S0-124b)', () => {
  const home = { lat: 33.98, lng: 35.62 };

  it('with none saved, Home opens the picker at the member’s campus', async () => {
    mockHome = { status: 'ready', home: null };
    await renderWithI18n(<EditProfileRoute />);
    expect(screen.queryByRole('button', { name: 'Remove home point' })).toBeNull();
    await fireEvent.press(screen.getByTestId('profile-edit-home'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/pin',
      params: { purpose: 'home', direction: 'to_campus', campus: CAMPUS },
    });
  });

  it('saves the point the picker this page opened hands back', async () => {
    mockHome = { status: 'ready', home: null };
    await renderWithI18n(<EditProfileRoute />);
    await fireEvent.press(screen.getByTestId('profile-edit-home'));
    putPinResult('home', { ...home, label: 'Kaslik' });
    await act(() => mockFocus?.());
    expect(mockSaveHome).toHaveBeenCalledWith(home);
  });

  it('never saves a point left behind from before this page opened the picker (another account’s)', async () => {
    mockHome = { status: 'ready', home: null };
    putPinResult('home', { ...home, label: 'Kaslik' });
    await renderWithI18n(<EditProfileRoute />);
    expect(mockSaveHome).not.toHaveBeenCalled();
    expect(takePinResult('home')).toBeNull();
  });

  it('shows a saved point, opens the picker on it, and removes it', async () => {
    mockHome = { status: 'ready', home };
    await renderWithI18n(<EditProfileRoute />);
    expect(screen.getByText('Saved point')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('profile-edit-home'));
    expect(mockSetPinStart).toHaveBeenCalledWith('home', home);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove home point' }));
    expect(mockSaveHome).toHaveBeenCalledWith(null);
  });

  it('says so when the server does not take the change', async () => {
    mockHome = { status: 'ready', home };
    mockSaveHome.mockResolvedValue(false);
    await renderWithI18n(<EditProfileRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove home point' }));
    expect(await screen.findByText("Couldn't save your home point. Try again.")).toBeOnTheScreen();
  });
});

describe('EditProfileRoute: the Car row (05 S0-129)', () => {
  const car = (id: string, model: string, colour: string, isDefault: boolean) => ({
    id,
    make: 'Zephyrine',
    model,
    category: 'compact',
    colour,
    isDefault,
  });

  it('shows the default car and opens My cars', async () => {
    mockCars = {
      status: 'ready',
      cars: [car('a', 'Moulin', 'red', false), car('b', 'Brise', 'grey', true)],
    };
    await renderWithI18n(<EditProfileRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Car, Zephyrine Brise, Grey' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/profile/vehicles');
  });

  it.each(['off', 'loading', 'error'])(
    'has no row while the cars’ read says %s',
    async (status) => {
      mockCars = { status };
      await renderWithI18n(<EditProfileRoute />);
      expect(screen.queryByRole('button', { name: /^Car/u })).toBeNull();
    },
  );

  it('shows the first car when none is the default, by its category when the model is not listed', async () => {
    mockCars = {
      status: 'ready',
      cars: [{ ...car('a', 'x', 'red', false), make: 'Other' }, car('b', 'Brise', 'grey', false)],
    };
    await renderWithI18n(<EditProfileRoute />);
    expect(screen.getByRole('button', { name: 'Car, Compact, Red' })).toBeOnTheScreen();
  });
});

describe('EditProfileRoute: the photo (B58; 05 M44, M45)', () => {
  const open = () => fireEvent.press(screen.getByRole('button', { name: 'Change photo' }));

  it('shows nothing of it while the switch is off', async () => {
    await renderWithI18n(<EditProfileRoute />);
    expect(screen.queryByRole('button', { name: 'Change photo' })).toBeNull();
  });

  it('chooses from the photos, then tells the profile', async () => {
    mockPhotos = 'on';
    await renderWithI18n(<EditProfileRoute />);
    await open();
    expect(
      screen.getByText('A clear photo of your face helps your co-riders recognise you.'),
    ).toBeOnTheScreen();
    // Who sees it, said before a photo is chosen (08 §20.8; search results show it too, X1-9).
    expect(
      screen.getByText(
        'Optional. Shown to members you share a ride, a request or a chat with, and to members who find your trip in search. We remove location and camera details from the file.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Choose from your photos' }));
    expect(mockChoose).toHaveBeenCalledTimes(1);
    expect(mockPhotoChanged).toHaveBeenCalledWith(MAYA, true);
    expect(screen.queryByRole('button', { name: 'Choose from your photos' })).toBeNull();
    expect(screen.getByText('Photo saved.')).toBeOnTheScreen();
  });

  it('removes the photo a member has', async () => {
    mockPhotos = 'on';
    mockProfile = { kind: 'ready', profile: { ...MAYA, hasPhoto: true } };
    await renderWithI18n(<EditProfileRoute />);
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove photo' }));
    expect(mockRemovePhoto).toHaveBeenCalledTimes(1);
    expect(mockPhotoChanged).toHaveBeenCalledWith({ ...MAYA, hasPhoto: true }, false);
    expect(screen.getByText('Photo removed.')).toBeOnTheScreen();
  });

  it('keeps the sheet and says why when the upload is refused', async () => {
    mockPhotos = 'on';
    mockChoose.mockResolvedValue('failed');
    mockPhotoError = { code: 'rate_limited', params: { retry_after_s: 60 } };
    await renderWithI18n(<EditProfileRoute />);
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Choose from your photos' }));
    expect(mockPhotoChanged).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Choose from your photos' })).toBeOnTheScreen();
    expect(screen.getByTestId('photo-sheet-error')).toBeOnTheScreen();
  });
});
