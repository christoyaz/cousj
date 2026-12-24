// The driver ends a running trip (03 TR-7, §4.7 interrupt_trip; 05 M36; B38 leftovers): "Interrupt trip" asks first,
// with a reason (breakdown, accident, emergency, other) and an optional note, then sends one interrupt_trip with one
// key per ask. The consequence is the server's rule (TR-7): `other` cancels the seats on board and counts as a late
// cancellation; the three others send them to a moderator with no mark. The Supabase client is a fake.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  createElement,
  Fragment,
  useEffect,
  useImperativeHandle,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { renderWithI18n } from '../../../test/render';
import { InterruptTripHost } from '../screens/InterruptTripHost';
import { clearTapQueue, queueTap } from '../tap-queue';

type Answer = { data: unknown; error: unknown; status: number };

const mockCalls: { name: string; args: Record<string, unknown> }[] = [];
let mockRespond: (name: string) => Promise<Answer>;
let mockKeys = 0;

function MockBottomSheetModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  __esModule: true,
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        mockCalls.push({ name, args });
        return mockRespond(name);
      },
    }),
  }),
}));

jest.mock('../../live/live-account', () => ({ watchSignedIn: () => ({ stop: () => undefined }) }));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: '{}' },
  status,
});
const interrupted = (seats: 'cancelled' | 'disputed') => ({
  trip_id: TRIP,
  status: 'cancelled',
  cancelled_booking_ids: seats === 'cancelled' ? [BOOKING] : [],
  disputed_booking_ids: seats === 'disputed' ? [BOOKING] : [],
});

const onClose = jest.fn();
const onDone = jest.fn();
const renderHost = (visible = true) =>
  renderWithI18n(
    <InterruptTripHost tripId={TRIP} visible={visible} onClose={onClose} onDone={onDone} />,
  );
const confirm = () => screen.getByRole('button', { name: 'Interrupt trip' });
const sent = () => mockCalls.filter((c) => c.name === 'interrupt_trip');

beforeEach(() => {
  mockCalls.length = 0;
  mockKeys = 0;
  onClose.mockReset();
  onDone.mockReset();
  mockRespond = () => Promise.resolve(ok(interrupted('cancelled')));
});

describe('InterruptTripHost (M36, the driver ends a running trip)', () => {
  it('asks "Interrupt this trip?" with four reasons and nothing sent yet', async () => {
    await renderHost();
    expect(screen.getByRole('header', { name: 'Interrupt this trip?' })).toBeOnTheScreen();
    for (const name of ['Breakdown', 'Accident', 'Emergency', 'Other']) {
      expect(screen.getByRole('radio', { name })).toBeOnTheScreen();
    }
    expect(screen.getByText(/your passengers are told/i)).toBeOnTheScreen();
    expect(sent()).toHaveLength(0);
  });

  it('cannot run before a reason is chosen', async () => {
    await renderHost();
    expect(confirm()).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Breakdown' }));
    expect(confirm()).toBeEnabled();
  });

  it('says what each reason does to the booked seats (TR-7)', async () => {
    await renderHost();
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    expect(
      screen.getByText(
        "Your passengers' seats are cancelled. If any seat is booked, this counts as a late cancellation on your record.",
      ),
    ).toBeOnTheScreen();
    for (const name of ['Breakdown', 'Accident', 'Emergency']) {
      await fireEvent.press(screen.getByRole('radio', { name }));
      expect(
        screen.getByText(
          "Your passengers' seats are sent to a moderator, who decides. No mark is added by itself.",
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/late cancellation/)).not.toBeOnTheScreen();
    }
  });

  it('sends interrupt_trip with the reason, the trimmed note and one key, then says it is done', async () => {
    await renderHost();
    await fireEvent.press(screen.getByRole('radio', { name: 'Accident' }));
    await fireEvent.changeText(
      screen.getByLabelText('Anything to add (optional)'),
      '  Flat tyre  ',
    );
    await fireEvent.press(confirm());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual([
      {
        name: 'interrupt_trip',
        args: {
          p_trip_id: TRIP,
          p_reason: 'accident',
          p_note: 'Flat tyre',
          p_client_event_id: '00000001-0000-4000-8000-000000000000',
        },
      },
    ]);
  });

  it('sends no note when none was written', async () => {
    await renderHost();
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    await fireEvent.press(confirm());
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(sent()[0]?.args.p_note).toBeNull();
  });

  it('keeps the sheet open on a refusal, and a retry of the same ask uses the same key', async () => {
    mockRespond = () => Promise.resolve(raised('invalid_state', 409));
    await renderHost();
    await fireEvent.press(screen.getByRole('radio', { name: 'Breakdown' }));
    await fireEvent.press(confirm());
    expect(await screen.findByTestId('tripday.interrupt.refusal')).toBeOnTheScreen();
    expect(
      screen.getByText("This can't be done any more. Refresh and try again."),
    ).toBeOnTheScreen();
    expect(onDone).not.toHaveBeenCalled();
    await fireEvent.press(confirm());
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1]?.args.p_client_event_id).toBe(sent()[0]?.args.p_client_event_id);
  });

  it('sends nothing twice while the write runs', async () => {
    let release: (answer: Answer) => void = () => undefined;
    mockRespond = () =>
      new Promise<Answer>((resolve) => {
        release = resolve;
      });
    await renderHost();
    await fireEvent.press(screen.getByRole('radio', { name: 'Emergency' }));
    await fireEvent.press(confirm());
    await fireEvent.press(confirm());
    expect(sent()).toHaveLength(1);
    await act(async () => {
      release(ok(interrupted('disputed')));
      await Promise.resolve();
    });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it('Keep driving closes it and sends nothing', async () => {
    await renderHost();
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Keep driving' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(sent()).toHaveLength(0);
  });

  it('starts empty each time it opens', async () => {
    const control: { show?: (visible: boolean) => void } = {};
    function Host() {
      const [visible, setVisible] = useState(true);
      useEffect(() => {
        control.show = setVisible;
      }, []);
      return (
        <InterruptTripHost tripId={TRIP} visible={visible} onClose={onClose} onDone={onDone} />
      );
    }
    await renderWithI18n(<Host />);
    mockRespond = () => Promise.resolve(raised('invalid_state', 409));
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    await fireEvent.changeText(screen.getByTestId('tripday.interrupt.note'), 'Flat tyre');
    await fireEvent.press(confirm());
    expect(await screen.findByTestId('tripday.interrupt.refusal')).toBeOnTheScreen();
    await act(() => control.show?.(false));
    await act(() => control.show?.(true));
    expect(confirm()).toBeDisabled();
    expect(screen.queryByTestId('tripday.interrupt.refusal')).not.toBeOnTheScreen();
    mockRespond = () => Promise.resolve(ok(interrupted('cancelled')));
    await fireEvent.press(screen.getByRole('radio', { name: 'Breakdown' }));
    await fireEvent.press(confirm());
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1]?.args.p_note).toBeNull();
  });

  describe('an arrival tap still waiting (05 §9.1): it goes first', () => {
    afterEach(() => clearTapQueue());

    /** An Absent kept from a moment without network. */
    const keepTap = async (answers: (null | { code: string })[]) => {
      await act(async () => {
        queueTap({
          key: `${TRIP}:absent`,
          tripId: TRIP,
          send: () => {
            mockCalls.push({ name: 'mark_absent', args: {} });
            const error = answers.length > 1 ? answers.shift() : answers[0];
            return Promise.resolve({ data: null, error: error ?? null, status: 0 } as never);
          },
        });
        await Promise.resolve();
      });
    };
    const interruptFor = async (reason: string) => {
      await fireEvent.press(screen.getByRole('radio', { name: reason }));
      await fireEvent.press(confirm());
    };

    it('sends it before the interruption', async () => {
      await renderHost();
      await keepTap([{ code: 'network' }, null]);
      await interruptFor('Other');
      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
      expect(mockCalls.map((call) => call.name)).toEqual([
        'mark_absent',
        'mark_absent',
        'interrupt_trip',
      ]);
    });

    it('that still cannot go: nothing is sent and the sheet says there is no connection', async () => {
      await renderHost();
      await keepTap([{ code: 'network' }]);
      await interruptFor('Other');
      expect(await screen.findByTestId('tripday.interrupt.refusal')).toBeOnTheScreen();
      expect(sent()).toHaveLength(0);
      expect(onDone).not.toHaveBeenCalled();
    });
  });
});
