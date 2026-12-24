// M35's route (05 §3.2 `(app)/person/[userId]`, M35, M68; B26): it reads the card of the `userId` param
// through usePersonCard (the hook has its own suite) and shows the loading, error and not-found states as the
// other routes do. Fictitious personas only; the hook is a fake, so no client is made.
import type { PersonCard } from '@cousj/api-client';
import { act, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { resetConnection, setConnection } from '../../../lib/connection';
import type { PersonCardQuery } from '../profile-reads-queries';
import { PersonCardRoute } from '../screens/PersonCardRoute';

// M68 comes from features/boot, whose barrel reaches AsyncStorage (B24): its Jest stand-in.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const MAYA_ID = '5b000000-0000-4000-8000-000000000001';

const mockParams: { userId?: string | string[] } = {};
const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
}));

const mockRetry = jest.fn();
const mockUsePersonCard = jest.fn<{ query: PersonCardQuery; retry: () => void }, [string]>();
jest.mock('../profile-reads-queries', () => ({
  usePersonCard: (userId: string) => mockUsePersonCard(userId),
}));

const MAYA: PersonCard = {
  id: MAYA_ID,
  firstName: 'Maya',
  lastName: 'Khoury',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  isDemo: false,
};

function reads(query: PersonCardQuery): void {
  mockUsePersonCard.mockReturnValue({ query, retry: mockRetry });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockParams.userId = MAYA_ID;
  mockRouter.canGoBack.mockReturnValue(true);
});

describe('second check of 24 Dec: M35 offline', () => {
  it('shows the offline strip over the loaded card', async () => {
    reads({ status: 'ready', card: MAYA });
    await renderWithI18n(<PersonCardRoute />);
    await act(() => setConnection({ offline: true }));
    expect(screen.queryByText(/^You're offline\./)).not.toBeNull();
  });
  afterEach(() => resetConnection());
});
