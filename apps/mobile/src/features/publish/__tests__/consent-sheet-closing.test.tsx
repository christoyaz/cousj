// A driver with no live-location consent publishes (05 M20, M38): M38 is drawn with the library's REAL
// BottomSheetModal, its provider and its portal (@gorhom/bottom-sheet 5.2.14). Only the inner animated BottomSheet
// is a stand-in: it opens at once, and close() reports onClose when the test says the closing animation ended.
// The page unmounts M38 while its sheet is open, so the library reports that close later: it must change nothing.
import { act, fireEvent, screen } from '@testing-library/react-native';
import {
  createElement,
  forwardRef as mockForward,
  Fragment,
  useEffect,
  useImperativeHandle,
  useRef,
  type ReactNode,
} from 'react';
import { SheetHost } from '../../../ui/SheetHost';
import { renderWithI18n } from '../../../test/render';
import { initialPublishForm } from '../form';
import { PublishDraftProvider } from '../PublishDraftProvider';
import { PublishReviewRoute } from '../screens/PublishReviewRoute';

type Answer = { data: unknown; error: unknown; status: number };
const mockCalls: string[] = [];
const mockHold: Record<string, (answer: Answer) => void> = {};
let mockClosed: (() => void) | null = null;
const mockReplace = jest.fn();
const CAMPUS = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: jest.requireActual<{ View: unknown }>('react-native').View,
}));
jest.mock('react-native-worklets', () =>
  jest.requireActual<object>(
    '../../../../../../node_modules/react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () =>
  jest.requireActual<object>('react-native-reanimated/mock'),
);
interface MockSheetProps {
  children?: ReactNode;
  onAnimate?: (from: number, to: number, fromPosition: number, toPosition: number) => void;
  onChange?: (index: number, position: number, type: number) => void;
  onClose?: () => void;
}

/** The library's inner sheet: what BottomSheetModal asks of it, with no animation of its own. */
function MockInnerSheet(props: MockSheetProps, ref: unknown) {
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  useImperativeHandle(ref as never, () => {
    const close = () => {
      latest.current.onAnimate?.(0, -1, 0, 0);
      mockClosed = () => latest.current.onClose?.();
    };
    return { close, forceClose: close, snapToIndex: () => undefined };
  });
  useEffect(() => {
    latest.current.onAnimate?.(-1, 0, 0, 0);
    latest.current.onChange?.(0, 0, 0);
  }, []);
  return createElement(Fragment, null, props.children);
}
jest.mock('@gorhom/bottom-sheet', () => {
  const library = '../../../../../../node_modules/@gorhom/bottom-sheet/lib/commonjs/components';
  jest.doMock(
    '../../../../../../node_modules/@gorhom/bottom-sheet/lib/commonjs/components/bottomSheet',
    () => ({ __esModule: true, default: mockForward(MockInnerSheet) }),
  );
  return {
    __esModule: true,
    ...jest.requireActual<object>('@gorhom/bottom-sheet/mock'),
    BottomSheetModal: jest.requireActual<{ default: unknown }>(`${library}/bottomSheetModal`)
      .default,
    BottomSheetModalProvider: jest.requireActual<{ default: unknown }>(
      `${library}/bottomSheetModalProvider`,
    ).default,
  };
});
// M20 reads the driver's cars (B57): off here, as with features.vehicles.
jest.mock('../../vehicles', () => ({
  ...jest.requireActual<object>('../../vehicles'),
  useMyVehicles: () => ({ state: { status: 'off' }, retry: jest.fn() }),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => ({
      abortSignal: () => {
        // The review's cost share read, not a publish call: these tests list only those.
        if (name === 'preview_seat_share') return Promise.resolve({ data: null, error: null });
        mockCalls.push(name);
        return new Promise((done) => {
          mockHold[name] = done;
        });
      },
    }),
  }),
}));
jest.mock('../../legal', () => ({
  ...jest.requireActual<object>('../../legal'),
  useLegalDocument: () => ({
    query: {
      status: 'ready',
      document: {
        kind: 'live_location_notice',
        version: 'live_location@v2',
        title: 'Live location',
        bodyMd: 'The notice.',
        publishedAt: '2026-12-01T08:00:00Z',
      },
    },
    retry: jest.fn(),
  }),
}));
jest.mock('../../campuses', () => ({
  useActiveCampuses: () => ({
    query: {
      status: 'ready',
      campuses: [
        {
          id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a',
          code: 'CST',
          name: 'CST',
          short_name: 'CST Mar Roukoz',
          aliases: [],
          address: 'Mkalles',
          sort: 1,
        },
      ],
    },
    retry: jest.fn(),
  }),
  useCampusPoints: () => ({ status: 'loading' }),
}));
jest.mock('../../../map', () => ({ TripRouteMap: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({
    push: jest.fn(),
    replace: mockReplace,
    back: jest.fn(),
    canDismiss: () => true,
    dismissAll: jest.fn(),
  }),
}));

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string): Answer => ({
  data: null,
  error: { code: 'PT409', message: code, details: '{}' },
  status: 409,
});
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(
  new Date(Date.now() + 86_400_000),
);
const PUBLISHED = ok({
  series_id: null,
  trip_ids: ['3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a9f'],
  first_departure_at: new Date(`${DAY}T12:00:00+02:00`).toISOString(),
});
const quoter = () =>
  Promise.resolve({
    data: {
      quoteId: '5e4d3c2b-1a09-4f8e-8d7c-6b5a4e3d2c1b',
      durationS: 1320,
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      route: null,
    },
    error: null,
  });
const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 40));
  });
const answer = async (name: string, value: Answer) => {
  await act(async () => {
    mockHold[name]?.(value);
    await new Promise((r) => setTimeout(r, 40));
  });
};

async function acceptedAndSending() {
  const day = DAY;
  await renderWithI18n(
    <SheetHost>
      <PublishDraftProvider
        quoter={quoter}
        initialForm={{
          ...initialPublishForm(new Date(), CAMPUS),
          direction: 'to_campus',
          place: { label: 'Zouk', lat: 33.97512, lng: 35.61234 },
          day,
          leaveAt: '12:00',
          arriveBy: '13:30',
        }}
      >
        <PublishReviewRoute />
      </PublishDraftProvider>
    </SheetHost>,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
  await flush();
  await answer('publish_trip', raised('live_consent_required'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Share my location' }));
  await flush();
  await answer('record_consent', ok({ purpose: 'live_location', action: 'grant', recorded: true }));
  expect(mockCalls).toEqual(['publish_trip', 'record_consent', 'publish_trip']);
  expect(mockClosed).not.toBeNull(); // the sheet is closing, its end not reported yet
}
beforeEach(() => {
  mockCalls.length = 0;
  mockClosed = null;
  mockReplace.mockClear();
});

const CLASH = 'This clashes with another trip or ride at the same time.';
const hidden = { includeHiddenElements: true } as const;

describe('M38 closed late by the library, after the page took it away', () => {
  it('the sheet ends closing while publish runs: M21 opens', async () => {
    await acceptedAndSending();
    await act(() => mockClosed?.());
    await answer('publish_trip', PUBLISHED);
    expect(mockReplace).toHaveBeenCalledWith('/publish/done');
  });
  it('published just as the sheet ends closing: M21 still opens', async () => {
    await acceptedAndSending();
    await act(async () => {
      mockHold['publish_trip']?.(PUBLISHED);
      for (let i = 0; i < 40; i += 1) await Promise.resolve();
      mockClosed?.();
    });
    await flush();
    expect(mockReplace).toHaveBeenCalledWith('/publish/done');
  });
  it('refused, then the sheet ends closing: the sentence stays', async () => {
    await acceptedAndSending();
    await answer('publish_trip', raised('booking_conflict'));
    expect(await screen.findByText(CLASH, hidden)).toBeOnTheScreen();
    await act(() => mockClosed?.());
    await flush();
    expect(await screen.findByText(CLASH, hidden)).toBeOnTheScreen();
  });
});
