// M62b's route (05 §3.2 `(app)/profile/reports`, M62b; B39): what Profile's "My reports" row, and the
// `report.received` / `report.closed` notifications, open. A card with its own bar (Back, "My reports") and
// MyReportsScreen fed by useMyReports, Get help to M67. The hook is a fake; fictitious data.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { MyReportsRoute } from '../screens/MyReportsRoute';
import type { MyReportsState } from '../screens/MyReportsScreen';

const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => mockRouter,
}));

const mockRetry = jest.fn();
let mockState: MyReportsState = { status: 'loading' };
jest.mock('../useMyReports', () => ({
  useMyReports: () => ({ state: mockState, retry: mockRetry }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
  mockState = {
    status: 'ready',
    reports: [
      {
        id: '5b000000-0000-4000-8000-0000000000a1',
        category: 'harassment',
        status: 'in_review',
        createdAt: '2026-12-20T10:00:00Z',
      },
    ],
  };
});

describe('MyReportsRoute: M62b', () => {
  it('has its own bar: the title and a Back that goes back, or home with nothing to go back to', async () => {
    await renderWithI18n(<MyReportsRoute />);
    expect(screen.getByText('My reports')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValue(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('lists each report with its category and one status word', async () => {
    await renderWithI18n(<MyReportsRoute />);
    expect(screen.getByTestId('report-row-5b000000-0000-4000-8000-0000000000a1')).toBeOnTheScreen();
    expect(screen.getByText('Under review')).toBeOnTheScreen();
    expect(screen.getByText(/Harassment or threats/u)).toBeOnTheScreen();
  });

  it('shows the error form with Try again and Get help', async () => {
    mockState = { status: 'error' };
    await renderWithI18n(<MyReportsRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/help');
  });

  it('shows the empty line when there are none, and the skeleton while loading', async () => {
    mockState = { status: 'ready', reports: [] };
    await renderWithI18n(<MyReportsRoute />);
    expect(screen.getByText("You haven't sent any reports.")).toBeOnTheScreen();
    await screen.unmount();
    mockState = { status: 'loading' };
    await renderWithI18n(<MyReportsRoute />);
    expect(screen.getByTestId('my-reports')).toBeOnTheScreen();
    expect(screen.queryByText("You haven't sent any reports.")).toBeNull();
    expect(screen.queryByTestId('my-reports.empty')).toBeNull();
  });
});
