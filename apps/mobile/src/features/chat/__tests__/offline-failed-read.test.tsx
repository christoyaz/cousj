import { resetConnection, setConnection } from '../../../lib/connection';
// M42's route (05 §3.2 `(app)/chat/[conversationId]`, M42; B35 part 3c): it reads the thread of the
// `conversationId` param through useConversation (the hook has its own suite) and draws ConversationScreen:
// the other member and the trip, the messages with my sends' states, the quick replies on trip day only, the
// composer, the read-only banner, "Reconnecting…", a refusal, and the loading, error and not-found states as
// the other routes do. Fictitious personas only; the hook is a fake.

import { screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import type { ReportOutcome, ReportSendStatus, ReportSubmission } from '../../safety';
import { ConversationRoute } from '../screens/ConversationRoute';

// M68 comes from features/boot, whose barrel reaches AsyncStorage (B24): its Jest stand-in.
import type { ConversationQuery } from '../conversation-queries';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const ID = '3c000000-0000-4000-8000-000000000001';

const mockParams: { conversationId?: string | string[] } = {};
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
  useIsFocused: () => true,
}));

const mockHook = {
  retry: jest.fn(),
  send: jest.fn(),
  resend: jest.fn(),
  loadOlder: jest.fn(),
};
const mockUseConversation = jest.fn<ConversationQuery, [string, boolean]>();

// The report's call is the safety feature's (useReportMember has its own suite): a fake that keeps its own status
// as the real hook does, so a failed send shows its strip and a reset clears it.
const mockReportHook: {
  submit: jest.Mock<Promise<ReportOutcome | null>, [string, ReportSubmission]>;
  reset: jest.Mock;
} = {
  submit: jest.fn<Promise<ReportOutcome | null>, [string, ReportSubmission]>(),
  reset: jest.fn(),
};
jest.mock('../../safety', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual<object>('../../safety'),
    useReportMember: () => {
      const [status, setStatus] = useState<ReportSendStatus>('idle');
      return {
        status,
        submit: async (id: string, submission: ReportSubmission) => {
          const outcome = await mockReportHook.submit(id, submission);
          setStatus(outcome === 'failed' ? 'error' : 'idle');
          return outcome;
        },
        reset: () => {
          setStatus('idle');
          mockReportHook.reset();
        },
      };
    },
  };
});

jest.mock('../conversation-queries', () => ({
  useConversation: (id: string, focused: boolean) => ({
    query: mockUseConversation(id, focused),
    ...mockHook,
  }),
}));

// Wed 16 Dec 2026, 10:00 in Beirut; the trip leaves Thu 17 Dec at 07:30.
const NOW = new Date('2026-12-16T08:00:00Z');

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW });
  mockParams.conversationId = ID;
  mockRouter.canGoBack.mockReturnValue(true);
  mockReportHook.submit.mockResolvedValue('sent');
});

afterEach(() => {
  jest.useRealTimers();
});

afterEach(() => resetConnection());

describe('offline: M42 offline before the thread loaded', () => {
  it('shows the offline strip on the failed page (05 §4.1 S-OFF)', async () => {
    mockParams.conversationId = ID;
    mockUseConversation.mockReturnValue({
      status: 'error',
      error: { code: 'network', params: {} },
      retrying: false,
    });
    setConnection({ offline: true });
    await renderWithI18n(<ConversationRoute />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(screen.queryByText(/You're offline/)).not.toBeNull();
  });
});
