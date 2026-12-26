// M62's route (05 §3.2 `(app)/report/new?subject=user&id=<id>`, M62; B39): what the person card's Report opens. It
// reads the member's name through usePersonCard (`not_found`, the server's one answer for a member outside the
// caller's ride context or a blocked one, is M68 and never says "blocked"), shows the two-step ReportSheet over a
// plain page, files the report as `profile` (useReportMember), says it in a snackbar, and goes back when the
// snackbar goes (to Home once it also blocked). A trip or a message to report is not built here: those subjects are M68 until their own part.
// Fictitious personas only; the hooks are fakes, so no client is made.
import type { PersonCard } from '@cousj/api-client';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import type { PersonCardQuery } from '../../profile/profile-reads-queries';
import { ReportRoute } from '../screens/ReportRoute';
import type { ReportOutcome } from '../useReportMember';

// M68 comes from features/boot, whose barrel reaches AsyncStorage (B24): its Jest stand-in.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const MAYA_ID = '5b000000-0000-4000-8000-000000000001';

const mockParams: { subject?: string | string[]; id?: string | string[]; from?: string } = {};
const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
  dismissTo: jest.fn(),
};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
}));

const mockRetry = jest.fn();
const mockUsePersonCard = jest.fn<{ query: PersonCardQuery; retry: () => void }, [string]>();
jest.mock('../../profile/profile-reads-queries', () => ({
  usePersonCard: (userId: string) => mockUsePersonCard(userId),
}));

const mockSubmit = jest.fn<Promise<ReportOutcome | null>, [string, unknown]>();
const mockReset = jest.fn();
const mockUseReportMember = jest.fn();
let mockStatus = 'idle';
jest.mock('../useReportMember', () => ({
  useReportMember: (source?: string) => {
    mockUseReportMember(source);
    return { status: mockStatus, submit: mockSubmit, reset: mockReset };
  },
}));

const MAYA: PersonCard = {
  id: MAYA_ID,
  firstName: 'Maya',
  lastName: 'Khoury',
  verified: true,
  faculty: null,
  isDemo: false,
};

function reads(query: PersonCardQuery): void {
  mockUsePersonCard.mockReturnValue({ query, retry: mockRetry });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockParams.subject = 'user';
  mockParams.id = MAYA_ID;
  mockStatus = 'idle';
  mockRouter.canGoBack.mockReturnValue(true);
  reads({ status: 'ready', card: MAYA });
});
afterEach(() => jest.useRealTimers());

async function fileReport() {
  await renderWithI18n(<ReportRoute />);
  await fireEvent.press(screen.getByRole('button', { name: 'Unsafe driving' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
}

describe('ReportRoute: M62 from the person card', () => {
  it('reads the member of the id param and opens "Report <full name>" with the categories', async () => {
    await renderWithI18n(<ReportRoute />);
    expect(mockUsePersonCard).toHaveBeenCalledWith(MAYA_ID);
    expect(screen.getByRole('header', { name: 'Report Maya Khoury' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Unsafe driving' })).toBeOnTheScreen();
  });

  it('keeps Close from closing the sheet while the report is being sent (the scrim and Back are covered by the ModalSheet suite)', async () => {
    mockStatus = 'sending';
    await renderWithI18n(<ReportRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('files the report as coming from the profile, not the chat', async () => {
    await renderWithI18n(<ReportRoute />);
    expect(mockUseReportMember).toHaveBeenCalledWith('profile');
  });

  it('files a report opened from a rating as one from the rating (M48)', async () => {
    mockParams.from = 'rating';
    await renderWithI18n(<ReportRoute />);
    expect(mockUseReportMember).toHaveBeenLastCalledWith('rating');
    delete mockParams.from;
  });

  it('offers "Also block <name>" and no "Attach my messages" (a person card has no chat)', async () => {
    await renderWithI18n(<ReportRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Unsafe driving' }));
    expect(screen.getByRole('checkbox', { name: 'Also block Maya Khoury' })).toBeOnTheScreen();
    expect(screen.queryByText(/Attach my messages/)).toBeNull();
  });

  it('sends the chosen category for that member, with no conversation attached', async () => {
    mockSubmit.mockResolvedValue('sent');
    await fileReport();
    expect(mockSubmit).toHaveBeenCalledWith(MAYA_ID, {
      category: 'unsafe_driving',
      note: null,
      alsoBlock: false,
      includeConversation: false,
    });
  });

  it('says "Report sent." in a snackbar and goes back only when the snackbar goes', async () => {
    mockSubmit.mockResolvedValue('sent');
    await fileReport();
    expect(screen.getByText('Report sent.')).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();
    await act(() => {
      jest.advanceTimersByTime(12_000);
    });
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('names the member when the block went through, and when it did not', async () => {
    mockSubmit.mockResolvedValue('sent_blocked');
    await fileReport();
    expect(screen.getByText('Report sent. Maya Khoury is blocked.')).toBeOnTheScreen();
    await screen.unmount();
    mockSubmit.mockResolvedValue('sent_block_failed');
    await fileReport();
    expect(screen.getByText("Report sent, but Maya Khoury couldn't be blocked.")).toBeOnTheScreen();
  });

  it('keeps the sheet open and says nothing was filed when the send fails or is refused', async () => {
    mockSubmit.mockResolvedValue('failed');
    await fileReport();
    expect(screen.getByRole('button', { name: 'Send report' })).toBeOnTheScreen();
    expect(screen.queryByText('Report sent.')).toBeNull();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('goes back from Close, and resets the failure first', async () => {
    await renderWithI18n(<ReportRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockReset).toHaveBeenCalled();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('goes home when there is nothing to go back to', async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    await renderWithI18n(<ReportRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});

describe('ReportRoute: what it will not report', () => {
  it('is M68 for a member the server does not show (unknown, unrelated or blocked), never saying "blocked"', async () => {
    reads({ status: 'notFound' });
    await renderWithI18n(<ReportRoute />);
    expect(screen.queryByRole('header', { name: /^Report / })).toBeNull();
    expect(screen.queryByText(/blocked/i)).toBeNull();
  });

  it('is M68 for a subject that is not built here (a trip or a message) and for a missing or listed id', async () => {
    for (const patch of [
      { subject: 'trip' },
      { subject: 'message' },
      { subject: undefined },
      { id: undefined },
      { id: ['a', 'b'] },
    ]) {
      jest.clearAllMocks();
      Object.assign(mockParams, { subject: 'user', id: MAYA_ID }, patch);
      reads({ status: 'notFound' });
      await renderWithI18n(<ReportRoute />);
      expect(mockUsePersonCard).toHaveBeenCalledWith('');
      expect(screen.queryByRole('header', { name: /^Report / })).toBeNull();
      await screen.unmount();
    }
  });

  it('shows the loading rows while the member is read, and Try again when the read fails', async () => {
    reads({ status: 'loading' });
    await renderWithI18n(<ReportRoute />);
    expect(screen.getByTestId('report-loading')).toBeOnTheScreen();
    await screen.unmount();
    reads({ status: 'error', error: { code: 'unknown', params: {} }, retrying: false });
    await renderWithI18n(<ReportRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetry).toHaveBeenCalledTimes(1);
  });

  // Back would land on the card of the member just blocked (M68's case), so this leaves as M63 does.
  it('goes Home, not back, once the report also blocked the member', async () => {
    mockSubmit.mockResolvedValue('sent_blocked');
    await fileReport();
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/');
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('goes back when the block failed: the card is still theirs to see', async () => {
    mockSubmit.mockResolvedValue('sent_block_failed');
    await fileReport();
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });
});

// 07 §9: the stack draws no header, so these pages carry their own way out, as M35 does.
describe.each([
  ['loading', { status: 'loading' }],
  ['failed', { status: 'error', error: { code: 'unknown', params: {} }, retrying: false }],
] as const)('ReportRoute while %s', (_name, query) => {
  it('can be closed', async () => {
    reads(query);
    await renderWithI18n(<ReportRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
