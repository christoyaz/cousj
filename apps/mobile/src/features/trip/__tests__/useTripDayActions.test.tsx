// The driver's trip-day taps (05 M36; 03 §4.7): one call and one client event id per tap (kept after a failure, new
// after a success), the trip read again, too_early with its opening time, and an early Arrived waiting for a yes.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { clearTapQueue } from '../tap-queue';
import { useTripDayActions } from '../useTripDayActions';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown> };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Answer;
let mockKeys = 0;

let mockPromptDue = false;
jest.mock('../../live/live-readiness', () => ({
  locationPromptDue: () => Promise.resolve(mockPromptDue),
}));
jest.mock('../../live/live-account', () => ({ watchSignedIn: () => ({ stop: () => undefined }) }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
type StopReason = 'expired' | 'restart_failed' | 'ended';
let mockOutcome: { kind: 'sharing' } | { kind: 'not_shared'; reason: string } = { kind: 'sharing' };
let mockBegun: Array<{ tripId: string; onStopped: (reason: StopReason) => void }> = [];
// live-start's own state (live-start.test.ts), as a screen reads it through useLiveSharing
let mockSharingTrip: string | undefined;
let mockStop: StopReason | undefined;
let mockEarly = false;
let mockGate: Promise<void> | undefined;
let mockCleared: string[] = [];
const mockListeners = new Set<() => void>();
const mockChanged = () => mockListeners.forEach((listener) => listener());
jest.mock('../../live/live-start', () => ({
  beginLiveSharing: (tripId: string, onStopped: (reason: StopReason) => void) => {
    mockBegun.push({ tripId, onStopped });
    return mockGate === undefined ? Promise.resolve(mockOutcome) : mockGate.then(() => mockOutcome);
  },
  liveSharingTripId: () => mockSharingTrip,
  liveStopReason: (tripId: string) => (tripId === TRIP ? mockStop : undefined),
  liveEarlyArrival: (tripId: string) => tripId === TRIP && mockEarly,
  clearLiveStop: (tripId: string) => {
    mockCleared.push(tripId);
    mockStop = undefined;
  },
  subscribeLiveSharing: (listener: () => void) => {
    mockListeners.add(listener);
    return () => {
      mockListeners.delete(listener);
    };
  },
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        mockCalls.push({ name, args });
        return Promise.resolve(mockRespond({ name, args }));
      },
    }),
  }),
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, detail: object = {}): Answer => ({
  data: null,
  error: { code: 'PT409', message: code, details: JSON.stringify(detail) },
  status: 409,
});
const offline: Answer = {
  data: null,
  error: { message: 'TypeError: Network request failed' },
  status: 0,
};
const here = ok({
  booking_id: BOOKING,
  status: 'confirmed',
  at_pickup_at: '2026-12-18T07:32:00+02:00',
});
const arrival = ok({
  completed_booking_ids: [],
  disputed_booking_ids: [],
  trip_status: 'arrived',
  late_status: null,
});

const setup = async () => {
  const onChanged = jest.fn();
  const hook = await renderHook(() => useTripDayActions(TRIP, onChanged));
  return { onChanged, result: hook.result, unmount: hook.unmount };
};

beforeEach(() => {
  clearTapQueue();
  resetConnection();
  mockCalls.length = 0;
  mockKeys = 0;
  mockBegun = [];
  mockOutcome = { kind: 'sharing' };
  mockPromptDue = false;
  mockSharingTrip = undefined;
  mockStop = undefined;
  mockEarly = false;
  mockGate = undefined;
  mockCleared = [];
  mockListeners.clear();
});

describe('useTripDayActions', () => {
  it('Start trip sends start_trip for the trip and reads the trip again', async () => {
    mockRespond = () =>
      ok({ trip_id: TRIP, status: 'in_progress', started_at: '2026-12-18T07:25:00+02:00' });
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.start();
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(mockCalls.filter((call) => call.name === 'start_trip')).toEqual([
      { name: 'start_trip', args: { p_trip_id: TRIP } },
    ]);
  });

  // DS-07, 05 §4.4: invalid_state means the trip or the seat changed meanwhile: the day reads it again; only the
  // arrival taps say « already recorded » (a cancelled trip or seat would make that false for these).
  it('Arrived refused as invalid_state says it was already recorded and reads the trip again', async () => {
    mockRespond = () => raised('invalid_state', { state: 'arrived' });
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(result.current.notice).toEqual({
      kind: 'error',
      key: 'tripday.alreadyRecorded',
      params: {},
    });
  });

  it('Start trip refused as invalid_state reads the trip again with the generic sentence', async () => {
    mockRespond = () => raised('invalid_state', { state: 'cancelled' });
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.start();
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(result.current.notice).toEqual(expect.objectContaining({ key: 'errors.invalid_state' }));
  });

  it('a pickup code refused as invalid_state reads the trip again with the generic sentence', async () => {
    mockRespond = () => raised('invalid_state', { state: 'cancelled' });
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.code(BOOKING, '1234');
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(result.current.notice).toEqual(expect.objectContaining({ key: 'errors.invalid_state' }));
  });

  it('too_early comes back with the time it opens, and reads nothing again', async () => {
    mockRespond = () => raised('too_early', { opens_at: '2026-12-18T07:10:00+02:00' });
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.start();
    });
    await waitFor(() =>
      expect(result.current.notice).toEqual({
        kind: 'error',
        key: 'tripday.tooEarly',
        params: { time: '07:10' },
      }),
    );
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("a retry after a failure keeps the tap's id; the next tap after a success has a new one", async () => {
    const answers = [offline, here, here];
    mockRespond = () => answers.shift() ?? here;
    const { result } = await setup();
    for (const times of [1, 2, 3]) {
      await act(() => {
        result.current.here(BOOKING);
      });
      await waitFor(() => expect(mockCalls).toHaveLength(times));
      await waitFor(() => expect(result.current.busy).toBe(false));
    }
    const ids = mockCalls.map((c) => c.args['p_client_event_id']);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[1]);
    expect(result.current.notice).toBeNull();
  });

  it('Absent sends mark_absent for the booking', async () => {
    mockRespond = () => ok({ booking_id: BOOKING, status: 'no_show', outcome: 'no_show' });
    const { result } = await setup();
    await act(() => {
      result.current.absent(BOOKING);
    });
    await waitFor(() => expect(mockCalls).toHaveLength(1));
    expect(mockCalls[0]).toMatchObject({ name: 'mark_absent', args: { p_booking_id: BOOKING } });
  });

  it('an early Arrived waits for the yes, then records it with the confirmation', async () => {
    const answers = [raised('confirm_early_required'), arrival];
    mockRespond = () => answers.shift() ?? arrival;
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() => expect(result.current.notice).toEqual({ kind: 'early' }));
    await act(() => {
      result.current.arrived(true);
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(mockCalls[0]?.args).toMatchObject({ p_source: 'driver_tap', p_booking_ids: null });
    expect(mockCalls[0]?.args).not.toHaveProperty('p_confirm_early');
    expect(mockCalls[1]?.args).toMatchObject({ p_confirm_early: true });
    expect(result.current.notice).toBeNull();
  });

  describe('the phone found the arrival early (B38c, 04 §6.1)', () => {
    it('asks for the yes as an early tap does, and the yes records the arrival with the confirmation', async () => {
      mockEarly = true;
      mockRespond = () => arrival;
      const { result } = await setup();
      expect(result.current.notice).toEqual({ kind: 'early' });
      await act(() => {
        result.current.arrived(true);
      });
      await waitFor(() => expect(mockCalls[0]?.args).toMatchObject({ p_confirm_early: true }));
    });

    it('says nothing when the phone did not', async () => {
      mockEarly = false;
      const { result } = await setup();
      expect(result.current.notice).toBeNull();
    });

    it("lets a refusal of the driver's own tap show over it", async () => {
      mockEarly = true;
      mockRespond = () => raised('too_early', { opens_at: '2026-12-22T07:30:00Z' });
      const { result } = await setup();
      await act(() => {
        result.current.arrived(true);
      });
      await waitFor(() => expect(result.current.notice?.kind).toBe('error'));
    });
  });

  describe('live sharing after Start trip (04 §5.2)', () => {
    const started = ok({
      trip_id: TRIP,
      status: 'in_progress',
      started_at: '2026-12-18T07:25:00+02:00',
    });

    it('begins sharing for the trip only after start_trip worked, once', async () => {
      mockRespond = () => started;
      const { onChanged, result } = await setup();
      await act(() => {
        result.current.start();
      });
      await waitFor(() => expect(mockBegun).toHaveLength(1));
      expect(mockBegun[0]?.tripId).toBe(TRIP);
      expect(onChanged).toHaveBeenCalledTimes(1);
      expect(result.current.notice).toBeNull();
    });

    it('begins nothing when start_trip is refused', async () => {
      mockRespond = () => raised('too_early', { opens_at: '2026-12-18T07:10:00+02:00' });
      const { result } = await setup();
      await act(() => {
        result.current.start();
      });
      await waitFor(() => expect(result.current.notice).not.toBeNull());
      expect(mockBegun).toEqual([]);
    });

    it('begins nothing for the other taps', async () => {
      mockRespond = () => here;
      const { result } = await setup();
      await act(() => {
        result.current.here(BOOKING);
      });
      await waitFor(() => expect(mockCalls).toHaveLength(1));
      await waitFor(() => expect(result.current.busy).toBe(false));
      expect(mockBegun).toEqual([]);
    });

    it.each([
      ['services_off', 'live.notShared.services_off'],
      ['permission_denied', 'live.notShared.permission_denied'],
      ['precise_required', 'live.notShared.precise_required'],
      ['unavailable', 'live.notShared.unavailable'],
    ])(
      'tells the driver when sharing did not start (%s), and the trip still started',
      async (reason, key) => {
        mockRespond = () => started;
        mockOutcome = { kind: 'not_shared', reason };
        const { onChanged, result } = await setup();
        await act(() => {
          result.current.start();
        });
        await waitFor(() =>
          expect(result.current.notice).toEqual({ kind: 'error', key, params: {} }),
        );
        expect(onChanged).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      ['expired', 'live.ended.cap'],
      ['restart_failed', 'live.ended.stopped'],
      ['ended', 'live.ended.stopped'],
    ] as const)('tells the driver when sharing stopped by itself (%s)', async (reason, key) => {
      mockRespond = () => started;
      const { result } = await setup();
      await act(() => {
        result.current.start();
      });
      await waitFor(() => expect(mockBegun).toHaveLength(1));
      await act(() => {
        mockBegun[0]?.onStopped(reason);
      });
      expect(result.current.notice).toEqual({ kind: 'error', key, params: {} });
    });

    it('the newest notice shows: sharing that stopped after a kept tap was refused is said', async () => {
      mockRespond = (call) => (call.name === 'start_trip' ? started : raised('invalid_state'));
      const { result } = await setup();
      await act(() => {
        result.current.start();
      });
      await waitFor(() => expect(mockBegun).toHaveLength(1));
      await act(() => {
        result.current.absent(BOOKING);
      });
      await waitFor(() =>
        expect(result.current.notice).toEqual(
          expect.objectContaining({ key: 'tripday.alreadyRecorded' }),
        ),
      );
      await act(() => {
        mockBegun[0]?.onStopped('expired');
      });
      expect(result.current.notice).toEqual({ kind: 'error', key: 'live.ended.cap', params: {} });
    });

    describe('the consent asked again at Start trip (04 §5.1, 05 M38)', () => {
      const names = () => mockCalls.map((call) => call.name);
      const granted = ok({ purpose: 'live_location', action: 'grant', recorded: true });
      const answerStart = (call: Call) => (call.name === 'record_consent' ? granted : started);
      const consentNeeded = { kind: 'not_shared', reason: 'consent_required' } as const;
      const startNeedingConsent = async () => {
        mockRespond = answerStart;
        mockOutcome = consentNeeded;
        const hook = await setup();
        await act(() => {
          hook.result.current.start();
        });
        await waitFor(() => expect(hook.result.current.consent).not.toBeNull());
        return hook;
      };

      it('opens the consent sheet instead of a sentence when the server needs the consent', async () => {
        const { onChanged, result } = await startNeedingConsent();
        expect(result.current.consent).toEqual({ recording: false });
        expect(result.current.notice).toBeNull();
        expect(onChanged).toHaveBeenCalledTimes(1);
        expect(mockBegun).toHaveLength(1);
      });

      it('shares nothing while the sheet is open, and records nothing until the driver agrees', async () => {
        const { result } = await startNeedingConsent();
        expect(mockBegun).toHaveLength(1);
        expect(names()).toEqual(['start_trip', 'list_my_consents']);
        expect(result.current.busy).toBe(false);
      });

      it('Share my location records the version shown, then asks to share again', async () => {
        const { result } = await startNeedingConsent();
        mockOutcome = { kind: 'sharing' };
        await act(() => {
          result.current.acceptConsent('live_location@v2');
        });
        await waitFor(() => expect(mockBegun).toHaveLength(2));
        expect(mockCalls[2]).toEqual({
          name: 'record_consent',
          args: {
            p_purpose: 'live_location',
            p_text_version: 'live_location@v2',
            p_action: 'grant',
          },
        });
        expect(mockBegun[1]?.tripId).toBe(TRIP);
        expect(result.current.consent).toBeNull();
        expect(result.current.notice).toBeNull();
      });

      it('a grant that fails keeps the sheet open with its error and starts nothing', async () => {
        const { result } = await startNeedingConsent();
        mockRespond = (call) => (call.name === 'record_consent' ? offline : started);
        await act(() => {
          result.current.acceptConsent('live_location@v2');
        });
        await waitFor(() =>
          expect(result.current.consent).toEqual({
            recording: false,
            error: expect.objectContaining({ code: 'network' }) as unknown,
          }),
        );
        expect(mockBegun).toHaveLength(1);
        expect(result.current.notice).toBeNull();
      });

      it('a grant that throws keeps the sheet open too', async () => {
        const { result } = await startNeedingConsent();
        mockRespond = () => {
          throw new Error('boom');
        };
        await act(() => {
          result.current.acceptConsent('live_location@v2');
        });
        await waitFor(() => expect(result.current.consent?.error).toBeDefined());
        expect(mockBegun).toHaveLength(1);
      });

      it('Try again after a failed grant records the grant once more and shares', async () => {
        const { result } = await startNeedingConsent();
        mockRespond = (call) => (call.name === 'record_consent' ? offline : started);
        await act(() => {
          result.current.acceptConsent('live_location@v2');
        });
        await waitFor(() => expect(result.current.consent?.error).toBeDefined());
        mockRespond = answerStart;
        mockOutcome = { kind: 'sharing' };
        await act(() => {
          result.current.acceptConsent('live_location@v2');
        });
        await waitFor(() => expect(mockBegun).toHaveLength(2));
        expect(result.current.consent).toBeNull();
      });

      it('Not now starts nothing: the trip runs and the driver reads that the consent is needed', async () => {
        const { result } = await startNeedingConsent();
        await act(() => {
          result.current.declineConsent();
        });
        expect(result.current.consent).toBeNull();
        expect(result.current.notice).toEqual({
          kind: 'error',
          key: 'live.notShared.consent_required',
          params: {},
        });
        expect(mockBegun).toHaveLength(1);
        expect(names()).toEqual(['start_trip', 'list_my_consents']);
      });

      it('asks only once: a second refusal for the consent is a sentence, never a second sheet', async () => {
        const { result } = await startNeedingConsent();
        await act(() => {
          result.current.acceptConsent('live_location@v2');
        });
        await waitFor(() => expect(mockBegun).toHaveLength(2));
        await waitFor(() => expect(result.current.notice).not.toBeNull());
        expect(result.current.consent).toBeNull();
        expect(result.current.notice).toEqual({
          kind: 'error',
          key: 'live.notShared.consent_required',
          params: {},
        });
      });

      it('after the grant, another reason sharing did not start is told as it is', async () => {
        const { result } = await startNeedingConsent();
        mockOutcome = { kind: 'not_shared', reason: 'permission_denied' };
        await act(() => {
          result.current.acceptConsent('live_location@v2');
        });
        await waitFor(() =>
          expect(result.current.notice).toEqual({
            kind: 'error',
            key: 'live.notShared.permission_denied',
            params: {},
          }),
        );
        expect(result.current.consent).toBeNull();
      });

      it('a stop by itself after the second begin is told like the first', async () => {
        const { result } = await startNeedingConsent();
        mockOutcome = { kind: 'sharing' };
        await act(() => {
          result.current.acceptConsent('live_location@v2');
        });
        await waitFor(() => expect(mockBegun).toHaveLength(2));
        await act(() => {
          mockBegun[1]?.onStopped('expired');
        });
        expect(result.current.notice).toEqual({ kind: 'error', key: 'live.ended.cap', params: {} });
      });

      it('a second Share my location tap while the grant runs records once', async () => {
        const { result } = await startNeedingConsent();
        mockOutcome = { kind: 'sharing' };
        await act(() => {
          result.current.acceptConsent('live_location@v2');
          result.current.acceptConsent('live_location@v2');
        });
        await waitFor(() => expect(mockBegun).toHaveLength(2));
        expect(mockCalls.filter((call) => call.name === 'record_consent')).toHaveLength(1);
      });

      it('Not now while the grant runs does nothing', async () => {
        const { result } = await startNeedingConsent();
        mockOutcome = { kind: 'sharing' };
        await act(() => {
          result.current.acceptConsent('live_location@v2');
          result.current.declineConsent();
        });
        await waitFor(() => expect(mockBegun).toHaveLength(2));
        expect(result.current.notice).toBeNull();
      });

      describe('asked before the phone is asked for its location (05 M38, §10.4)', () => {
        const consentRow = (state: 'granted' | 'withdrawn', upToDate: boolean) => [
          {
            purpose: 'live_location',
            state,
            version: state === 'granted' && upToDate ? 'live_location@v2' : 'live_location@v1',
            at: '2026-10-12T09:00:00+03:00',
            current_version: 'live_location@v2',
            up_to_date: upToDate && state === 'granted',
          },
        ];
        const answerWith = (list: Answer) => (call: Call) =>
          call.name === 'list_my_consents'
            ? list
            : call.name === 'record_consent'
              ? granted
              : started;

        it('a consent that is not up to date opens the sheet before sharing is tried at all', async () => {
          mockRespond = answerWith(ok(consentRow('withdrawn', false)));
          const { result } = await setup();
          await act(() => {
            result.current.start();
          });
          await waitFor(() => expect(result.current.consent).toEqual({ recording: false }));
          expect(mockBegun).toEqual([]);
          expect(names()).toEqual(['start_trip', 'list_my_consents']);
          expect(result.current.notice).toBeNull();
        });

        it('Share my location then records the version and shares once, without reading the consents again', async () => {
          mockRespond = answerWith(ok(consentRow('withdrawn', false)));
          const { result } = await setup();
          await act(() => {
            result.current.start();
          });
          await waitFor(() => expect(result.current.consent).not.toBeNull());
          await act(() => {
            result.current.acceptConsent('live_location@v2');
          });
          await waitFor(() => expect(mockBegun).toHaveLength(1));
          expect(names()).toEqual(['start_trip', 'list_my_consents', 'record_consent']);
          expect(result.current.consent).toBeNull();
        });

        it('Not now shares nothing and says so', async () => {
          mockRespond = answerWith(ok(consentRow('withdrawn', false)));
          const { result } = await setup();
          await act(() => {
            result.current.start();
          });
          await waitFor(() => expect(result.current.consent).not.toBeNull());
          await act(() => {
            result.current.declineConsent();
          });
          expect(mockBegun).toEqual([]);
          expect(result.current.notice).toEqual({
            kind: 'error',
            key: 'live.notShared.consent_required',
            params: {},
          });
        });

        describe('the notice before the phone asks for its location (08 live.disclosure, Play prominent disclosure)', () => {
          it('a consent that is up to date but a permission not given opens the notice before sharing is tried', async () => {
            mockPromptDue = true;
            mockRespond = answerWith(ok(consentRow('granted', true)));
            const { result } = await setup();
            await act(() => {
              result.current.start();
            });
            await waitFor(() =>
              expect(result.current.consent).toEqual({ recording: false, notice: true }),
            );
            expect(mockBegun).toEqual([]);
            expect(result.current.notice).toBeNull();
          });

          it('Share my location records nothing, the consent stands, and shares once', async () => {
            mockPromptDue = true;
            mockRespond = answerWith(ok(consentRow('granted', true)));
            const { result } = await setup();
            await act(() => {
              result.current.start();
            });
            await waitFor(() => expect(result.current.consent).not.toBeNull());
            await act(() => {
              result.current.acceptConsent('live_location@v2');
            });
            await waitFor(() => expect(mockBegun).toHaveLength(1));
            expect(names()).toEqual(['start_trip', 'list_my_consents']);
            expect(result.current.consent).toBeNull();
          });

          it('Not now shares nothing and says the location was not allowed', async () => {
            mockPromptDue = true;
            mockRespond = answerWith(ok(consentRow('granted', true)));
            const { result } = await setup();
            await act(() => {
              result.current.start();
            });
            await waitFor(() => expect(result.current.consent).not.toBeNull());
            await act(() => {
              result.current.declineConsent();
            });
            expect(mockBegun).toEqual([]);
            expect(result.current.notice).toEqual({
              kind: 'error',
              key: 'live.notShared.permission_denied',
              params: {},
            });
          });

          it('a consent read that failed still opens the consent sheet when the server then needs the consent', async () => {
            mockPromptDue = true;
            mockRespond = answerWith(offline);
            const { result } = await setup();
            await act(() => {
              result.current.start();
            });
            await waitFor(() =>
              expect(result.current.consent).toEqual({ recording: false, notice: true }),
            );
            mockOutcome = { kind: 'not_shared', reason: 'consent_required' };
            await act(() => {
              result.current.acceptConsent('live_location@v2');
            });
            await waitFor(() => expect(result.current.consent).toEqual({ recording: false }));
            expect(result.current.notice).toBeNull();
          });

          it('a consent that is due too asks once: the consent sheet is the notice', async () => {
            mockPromptDue = true;
            mockRespond = answerWith(ok(consentRow('withdrawn', false)));
            const { result } = await setup();
            await act(() => {
              result.current.start();
            });
            await waitFor(() => expect(result.current.consent).toEqual({ recording: false }));
            await act(() => {
              result.current.acceptConsent('live_location@v2');
            });
            await waitFor(() => expect(mockBegun).toHaveLength(1));
            expect(result.current.consent).toBeNull();
          });

          it('a permission already given opens no notice', async () => {
            mockPromptDue = false;
            mockRespond = answerWith(ok(consentRow('granted', true)));
            const { result } = await setup();
            await act(() => {
              result.current.start();
            });
            await waitFor(() => expect(mockBegun).toHaveLength(1));
            expect(result.current.consent).toBeNull();
          });
        });

        it('a consent that is up to date goes straight to sharing, with no sheet', async () => {
          mockRespond = answerWith(ok(consentRow('granted', true)));
          const { result } = await setup();
          await act(() => {
            result.current.start();
          });
          await waitFor(() => expect(mockBegun).toHaveLength(1));
          expect(result.current.consent).toBeNull();
        });

        it.each([
          ['a read that fails', offline],
          ['an answer that does not parse', ok({ nonsense: true })],
        ])('%s leaves the decision to the server: sharing is tried', async (_name, list) => {
          mockRespond = answerWith(list);
          const { result } = await setup();
          await act(() => {
            result.current.start();
          });
          await waitFor(() => expect(mockBegun).toHaveLength(1));
          expect(result.current.consent).toBeNull();
        });

        it('a read that throws leaves the decision to the server too', async () => {
          mockRespond = (call) => {
            if (call.name === 'list_my_consents') throw new Error('boom');
            return started;
          };
          const { result } = await setup();
          await act(() => {
            result.current.start();
          });
          await waitFor(() => expect(mockBegun).toHaveLength(1));
        });

        it('a driver who leaves while the consents are being read gets no sheet and no location prompt', async () => {
          let release: (value: Answer) => void = () => undefined;
          mockRespond = (call) =>
            call.name === 'list_my_consents'
              ? (new Promise<Answer>((resolve) => {
                  release = resolve;
                }) as unknown as Answer)
              : started;
          const { result, unmount } = await setup();
          await act(() => {
            result.current.start();
          });
          await waitFor(() => expect(names()).toContain('list_my_consents'));
          await unmount();
          release(ok(consentRow('granted', true)));
          await act(() => Promise.resolve());
          expect(mockBegun).toEqual([]);
        });

        it('Not now, then Share my location in the same moment records nothing and shares nothing', async () => {
          mockRespond = answerWith(ok(consentRow('withdrawn', false)));
          const { result } = await setup();
          await act(() => {
            result.current.start();
          });
          await waitFor(() => expect(result.current.consent).not.toBeNull());
          await act(() => {
            result.current.declineConsent();
            result.current.acceptConsent('live_location@v2');
          });
          expect(names()).not.toContain('record_consent');
          expect(mockBegun).toEqual([]);
        });
      });

      it('a driver who leaves while the grant is on its way shares nothing', async () => {
        const { result, unmount } = await startNeedingConsent();
        let release: (value: Answer) => void = () => undefined;
        mockRespond = (call) =>
          call.name === 'record_consent'
            ? (new Promise<Answer>((resolve) => {
                release = resolve;
              }) as unknown as Answer)
            : started;
        await act(() => {
          result.current.acceptConsent('live_location@v2');
        });
        expect(result.current.consent).toEqual({ recording: true });
        await unmount();
        release(granted);
        await act(() => Promise.resolve());
        expect(mockBegun).toHaveLength(1);
      });
    });
  });
  describe('sharing again after the app was closed in a started trip (04 §6.4, §5.1)', () => {
    const names = () => mockCalls.map((call) => call.name);
    const granted = ok({ purpose: 'live_location', action: 'grant', recorded: true });
    const upToDate = ok([]);
    const answerResume = (call: Call) =>
      call.name === 'record_consent' ? granted : call.name === 'list_my_consents' ? upToDate : here;

    it('Share my position shares for the trip, calls no start_trip and reads nothing again', async () => {
      mockRespond = answerResume;
      const { onChanged, result } = await setup();
      expect(result.current.canResume).toBe(true);
      await act(() => {
        result.current.resume();
      });
      await waitFor(() => expect(mockBegun).toHaveLength(1));
      expect(mockBegun[0]?.tripId).toBe(TRIP);
      expect(names()).toEqual(['list_my_consents']);
      expect(onChanged).not.toHaveBeenCalled();
      expect(result.current.notice).toBeNull();
    });

    it('does nothing while the position is already shared, and offers nothing then', async () => {
      mockRespond = answerResume;
      mockSharingTrip = TRIP;
      const { result } = await setup();
      expect(result.current.sharing).toBe(true);
      expect(result.current.canResume).toBe(false);
      await act(() => {
        result.current.resume();
      });
      expect(mockBegun).toEqual([]);
      expect(names()).toEqual([]);
    });

    it('follows live-start: the offer goes when sharing starts and returns when it stops', async () => {
      const { result } = await setup();
      expect(result.current.canResume).toBe(true);
      await act(() => {
        mockSharingTrip = TRIP;
        mockChanged();
      });
      expect(result.current.canResume).toBe(false);
      await act(() => {
        mockSharingTrip = undefined;
        mockChanged();
      });
      expect(result.current.canResume).toBe(true);
    });

    it('a second tap while the first is still starting begins once, and the offer is gone meanwhile', async () => {
      mockRespond = answerResume;
      let open: () => void = () => undefined;
      mockGate = new Promise<void>((resolve) => (open = resolve));
      const { result } = await setup();
      await act(() => {
        result.current.resume();
      });
      await waitFor(() => expect(mockBegun).toHaveLength(1));
      expect(result.current.canResume).toBe(false);
      await act(() => {
        result.current.resume();
      });
      expect(mockBegun).toHaveLength(1);
      await act(async () => {
        open();
        await mockGate;
      });
      await waitFor(() => expect(result.current.canResume).toBe(true));
    });

    it.each([
      ['permission_denied', 'live.notShared.permission_denied'],
      ['services_off', 'live.notShared.services_off'],
      ['unavailable', 'live.notShared.unavailable'],
    ])('says why when sharing did not start (%s), and the offer stays', async (reason, key) => {
      mockRespond = answerResume;
      mockOutcome = { kind: 'not_shared', reason };
      const { result } = await setup();
      await act(() => {
        result.current.resume();
      });
      await waitFor(() =>
        expect(result.current.notice).toEqual({ kind: 'error', key, params: {} }),
      );
      expect(result.current.canResume).toBe(true);
    });
  });

  describe('the stop notice outlives the screen (04 §5.7)', () => {
    it('a screen opened after sharing stopped by itself reads why', async () => {
      mockStop = 'expired';
      const { result } = await setup();
      expect(result.current.notice).toEqual({ kind: 'error', key: 'live.ended.cap', params: {} });
    });

    it('a stop that comes while the screen is open shows too, once live-start tells', async () => {
      const { result } = await setup();
      expect(result.current.notice).toBeNull();
      await act(() => {
        mockStop = 'ended';
        mockChanged();
      });
      expect(result.current.notice).toEqual({
        kind: 'error',
        key: 'live.ended.stopped',
        params: {},
      });
    });

    it('the next tap on the trip day clears it', async () => {
      mockRespond = () => here;
      mockStop = 'ended';
      const { result } = await setup();
      await act(() => {
        result.current.here(BOOKING);
      });
      await waitFor(() => expect(mockCleared).toEqual([TRIP]));
      await act(() => {
        mockChanged();
      });
      expect(result.current.notice).toBeNull();
    });

    it('the time limit stays after another tap, so the offer to share again does not return', async () => {
      mockRespond = () => here;
      mockStop = 'expired';
      const { result } = await setup();
      await act(() => {
        result.current.here(BOOKING);
      });
      await waitFor(() => expect(result.current.busy).toBe(false));
      expect(mockCleared).toEqual([]);
      expect(result.current.canResume).toBe(false);
    });

    it('says nothing when the trip has no stop', async () => {
      const { result } = await setup();
      expect(result.current.notice).toBeNull();
    });
  });
});

describe('arrival taps without network (05 §9.1)', () => {
  const backOnline = () =>
    act(async () => {
      setConnection({ offline: true });
      setConnection({ offline: false });
      await Promise.resolve();
    });
  const willSend = { kind: 'error', key: 'tripday.willSend', params: {} };

  it('keeps Absent and sends it when the network is back, with its id', async () => {
    mockRespond = () => offline;
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.absent(BOOKING);
    });
    await waitFor(() => expect(result.current.notice).toEqual(willSend));
    mockRespond = () => ok({ booking_id: BOOKING, status: 'no_show', outcome: 'no_show' });
    await backOnline();
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(result.current.notice).toBeNull();
    const sent = mockCalls.filter((call) => call.name === 'mark_absent');
    expect(sent).toHaveLength(2);
    expect(sent[1]?.args).toEqual(sent[0]?.args);
  });

  it('keeps Arrived with the time of the tap, and an early one then asks for the yes', async () => {
    mockRespond = () => offline;
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() => expect(result.current.notice).toEqual(willSend));
    mockRespond = () => raised('confirm_early_required');
    await backOnline();
    await waitFor(() => expect(result.current.notice).toEqual({ kind: 'early' }));
    const sent = mockCalls.filter((call) => call.name === 'report_arrival');
    expect(sent[1]?.args).toEqual(sent[0]?.args);
    mockRespond = () => arrival;
    await act(() => {
      result.current.arrived(true);
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(result.current.notice).toBeNull();
  });

  it('a kept tap refused later shows over an older notice (the driver was told it would go)', async () => {
    mockRespond = () => offline;
    const { result } = await setup();
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() => expect(result.current.notice).toEqual(willSend));
    await act(() => {
      result.current.here(BOOKING);
    });
    await waitFor(() =>
      expect(result.current.notice).toEqual({ kind: 'error', key: 'errors.network', params: {} }),
    );
    mockRespond = () => raised('confirm_early_required');
    await backOnline();
    await waitFor(() => expect(result.current.notice).toEqual({ kind: 'early' }));
  });

  it("keeps nothing else: a lost « I'm here » only says so", async () => {
    mockRespond = () => offline;
    const { result } = await setup();
    await act(() => {
      result.current.here(BOOKING);
    });
    await waitFor(() =>
      expect(result.current.notice).toEqual({ kind: 'error', key: 'errors.network', params: {} }),
    );
    await backOnline();
    expect(mockCalls.filter((call) => call.name === 'signal_at_pickup')).toHaveLength(1);
  });
});

describe('arrival taps keep their order (05 §9.1)', () => {
  it('an Arrived tapped behind a waiting Absent goes after it', async () => {
    mockRespond = () => offline;
    const { result } = await setup();
    await act(() => {
      result.current.absent(BOOKING);
    });
    await waitFor(() => expect(result.current.notice).not.toBeNull());
    mockRespond = (call) =>
      call.name === 'mark_absent'
        ? ok({ booking_id: BOOKING, status: 'no_show', outcome: 'no_show' })
        : arrival;
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() => expect(mockCalls.some((c) => c.name === 'report_arrival')).toBe(true));
    expect(mockCalls.map((call) => call.name)).toEqual([
      'mark_absent',
      'mark_absent',
      'report_arrival',
    ]);
  });

  it('a tap whose screen is left while it is on its way is still kept and sent', async () => {
    mockRespond = () => offline;
    const { result, unmount } = await setup();
    await act(async () => {
      result.current.arrived();
      await unmount();
    });
    mockRespond = () => arrival;
    await act(async () => {
      setConnection({ offline: true });
      setConnection({ offline: false });
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(mockCalls.filter((call) => call.name === 'report_arrival')).toHaveLength(2),
    );
  });

  it('boarding a passenger withdraws the waiting Absent', async () => {
    mockRespond = () => offline;
    const { result } = await setup();
    await act(() => {
      result.current.absent(BOOKING);
    });
    await waitFor(() => expect(result.current.notice).not.toBeNull());
    mockRespond = () =>
      ok({ booking_id: BOOKING, status: 'boarded', boarded_at: '2026-12-18T07:30:00+02:00' });
    await act(() => {
      result.current.boardWithoutCode(BOOKING);
    });
    await act(async () => {
      setConnection({ offline: true });
      setConnection({ offline: false });
      await Promise.resolve();
    });
    expect(mockCalls.filter((call) => call.name === 'mark_absent')).toHaveLength(1);
  });
});
