// B102, the accessibility pass without a phone (07 §9; 05 §14): what a screen reader hears and reaches on the
// sheets, lists and cards, as far as component tests show it. iOS has no live regions, so words are announced there.
import { fireEvent, screen } from '@testing-library/react-native';
import {
  createElement,
  Fragment,
  useImperativeHandle,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text } from 'react-native';
import type { TestInstance } from 'test-renderer';
import { LiveConsentSheet } from '../features/live/components/LiveConsentSheet';
import { InboxScreen } from '../features/notifications/screens/InboxScreen';
import { RequestDetailScreen, type RequestDetail } from '../features/requests';
import { RequestsScreen } from '../features/requests/screens/RequestsScreen';
import { BlockSheet } from '../features/safety/components/BlockSheet';
import { ReportSheet } from '../features/safety/components/ReportSheet';
import { renderWithI18n } from '../test/render';

function MockModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => {
  const mock = jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock');
  // The spread alone loses the default export, the sheet the map screens use.
  return { ...mock, __esModule: true, default: mock['default'], BottomSheetModal: MockModal };
});
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const said: string[] = [];
beforeEach(() => {
  said.length = 0;
  jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation((words) => void said.push(words));
  jest
    .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
    .mockImplementation((words) => void said.push(words));
});
afterEach(() => jest.restoreAllMocks());

function inLiveRegion(node: TestInstance): boolean {
  for (let n: TestInstance | null = node; n !== null; n = n.parent) {
    if (n.props['accessibilityLiveRegion'] === 'polite') return true;
  }
  return false;
}
/** The one focus stop that holds this node, if any. */
function stopOf(node: TestInstance): TestInstance | null {
  for (let n: TestInstance | null = node; n !== null; n = n.parent) {
    if (n.props['accessible'] === true && n.type !== 'Text') return n;
  }
  return null;
}

/** Draws `first`, then `then` after the outside button "change". */
function Change({ first, then }: { first: React.ReactElement; then: React.ReactElement }) {
  const [changed, setChanged] = useState(false);
  const word = 'change';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={word}
        onPress={() => setChanged(true)}
      >
        <Text>{word}</Text>
      </Pressable>
      {changed ? then : first}
    </>
  );
}
const change = () => fireEvent.press(screen.getByRole('button', { name: 'change' }));

const MAYA: RequestDetail = {
  kind: 'request',
  id: 'req-1',
  otherMember: { name: 'Maya Khoury', verified: true },
  trip: {
    departureAt: '2026-10-12T04:20:00Z',
    campusCode: 'CST',
    campus: 'CST Mar Roukoz',
    direction: 'to_campus',
  },
  stopLabel: 'Jal el Dib, by the bus stop',
  extraMinutes: 3,
  campusEtaAt: '2026-10-12T04:55:00Z',
  promiseAt: '2026-10-12T04:55:00Z',
};

describe('words that appear are said', () => {
  it.each(['ios', 'android'] as const)('M38 on %s: a grant that failed', async (platform) => {
    jest.replaceProperty(Platform, 'OS', platform);
    const sheet = (failed: boolean) => (
      <LiveConsentSheet
        visible
        text={
          failed
            ? { status: 'error', message: 'No connection.' }
            : { status: 'ready', version: 'live_location@v2', bodyMd: 'Notice.' }
        }
        onAccept={jest.fn()}
        onNotNow={jest.fn()}
        onRetry={jest.fn()}
      />
    );
    await renderWithI18n(<Change first={sheet(false)} then={sheet(true)} />);
    said.length = 0;
    await change();
    const error = screen.getByText('No connection.');
    if (platform === 'ios') expect(said).toContain('No connection.');
    else expect(inLiveRegion(error)).toBe(true);
  });

  it.each(['ios', 'android'] as const)(
    'M63 on %s: the trips a block will cancel, when they arrive',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const intro =
        'Your shared upcoming trips will be cancelled with no penalty for either of you:';
      const sheet = (ready: boolean) => (
        <BlockSheet
          personName="Karim Haddad"
          onConfirm={jest.fn()}
          onClose={jest.fn()}
          effects={
            ready ? [{ tripId: 't', departureAt: '2026-10-05T04:25:00Z', label: 'To CST' }] : []
          }
          effectsStatus={ready ? 'ready' : 'loading'}
        />
      );
      await renderWithI18n(<Change first={sheet(false)} then={sheet(true)} />);
      said.length = 0;
      await change();
      if (platform === 'ios') expect(said).toContain(intro);
      else expect(inLiveRegion(screen.getByText(intro))).toBe(true);
    },
  );
});

describe('controls and names', () => {
  it('M29: the name that opens the person card is a button', async () => {
    await renderWithI18n(
      <RequestDetailScreen
        detail={MAYA}
        onAccept={jest.fn()}
        onDecline={jest.fn()}
        onOpenPerson={jest.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Maya Khoury, Verified, asks for a seat' }),
    ).toBeOnTheScreen();
  });

  it('M13: a history card is one stop', async () => {
    await renderWithI18n(
      <RequestsScreen
        state={{
          status: 'ready',
          toAnswer: [],
          sent: [],
          history: [
            {
              id: 'h',
              otherMember: { name: 'Maya Khoury', verified: false },
              outcome: 'expired',
              at: '2026-10-12T04:30:00.000Z',
            },
          ],
        }}
        onOpen={jest.fn()}
        onWithdraw={jest.fn()}
        onRemoveRideRequest={jest.fn()}
        onRetry={jest.fn()}
        onHelp={jest.fn()}
      />,
    );
    expect(stopOf(screen.getByLabelText('Maya Khoury'))).not.toBeNull();
  });

  it('M43: a changed departure is read in words, not with an arrow', async () => {
    await renderWithI18n(
      <InboxScreen
        state={{
          kind: 'ready',
          notifications: [
            {
              id: 'n',
              type: 'trip.edited',
              ctx: {
                driver_name: 'Karim Haddad',
                departure_at: '2026-10-12T04:40:00Z',
                old_departure_at: '2026-10-12T04:30:00Z',
                new_departure_at: '2026-10-12T04:40:00Z',
              },
              createdAt: new Date('2026-10-11T08:00:00Z'),
              readAt: null,
            },
          ],
        }}
        now={new Date('2026-10-11T09:00:00Z')}
        campusCodes={new Map()}
        onSeen={jest.fn()}
        onOpen={jest.fn()}
        onHelp={jest.fn()}
      />,
    );
    const row = screen.getByRole('button', { name: /Karim Haddad changed/ });
    expect(row.props['accessibilityLabel']).not.toContain('→');
    expect(row.props['accessibilityLabel']).toContain('Departure was 07:30, now 07:40');
  });

  it('M62 with no checkbox draws no empty gap', async () => {
    await renderWithI18n(
      <ReportSheet
        subjectName="Karim Haddad"
        status="idle"
        canBlock={false}
        onSubmit={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByTestId('report-category-harassment'));
    expect(screen.queryByTestId('report-options')).toBeNull();
  });

  it('M62 from a chat: each of the two checkboxes keeps 48 dp', async () => {
    await renderWithI18n(
      <ReportSheet
        subjectName="Karim Haddad"
        status="idle"
        canAttachConversation
        onSubmit={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByTestId('report-category-harassment'));
    const [bottom = 0, top = 0] = screen
      .getAllByRole('checkbox')
      .map(
        (box, index) =>
          (box.props['hitSlop'] as { top: number; bottom: number })[index === 0 ? 'bottom' : 'top'],
      );
    const group = screen.getByTestId('report-options').props['style'] as object;
    const { gap } = StyleSheet.flatten(group) as { gap: number };
    // Siblings: where the two slops overlap, the later one takes the touch.
    expect(gap).toBeGreaterThanOrEqual(bottom + top);
  });
});
