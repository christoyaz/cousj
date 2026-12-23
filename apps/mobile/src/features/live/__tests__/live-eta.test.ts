// B38b (04 §5.6): the driver's arrival times. Fictitious points; no phone, no network.
import { createLiveEta, type LiveEtaPorts } from '../live-eta';

const SESSION = 'a3a00000-0000-4000-8000-000000000001';
const at = (lat: number) => ({ latitude: lat, longitude: 35.6 });
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

type Legs = Array<[number | null, 'pickup' | 'dropoff' | 'campus' | 'destination', number]>;
const answer = (legs: Legs, todFactor = 1.5) => ({
  data: {
    legs: legs.map(([seq, kind, durationS]) => ({ seq, kind, durationS })),
    todFactor,
    dwellS: 60,
  },
  error: null,
});

function setup(
  legs: Legs = [
    [1, 'pickup', 100],
    [2, 'pickup', 200],
    [null, 'campus', 300],
  ],
) {
  const clock = { now: 1_000_000 };
  const call = jest.fn<ReturnType<LiveEtaPorts['call']>, Parameters<LiveEtaPorts['call']>>(() =>
    Promise.resolve(answer(legs)),
  );
  const eta = createLiveEta({ call, now: () => clock.now });
  return { clock, call, eta };
}

describe('createLiveEta', () => {
  it('has no times before the first answer', () => {
    expect(setup().eta.current()).toEqual({ stops: [], src: 'model' });
  });

  it('adds the legs, times the factor, plus a dwell for each pickup before the stop', async () => {
    const { eta, call } = setup();
    eta.observe(SESSION, at(33.9), false);
    await flush();
    expect(call.mock.calls[0]?.[0]).toEqual({
      sessionId: SESSION,
      pos: { lat: 33.9, lng: 35.6 },
      remainingSeqs: [1, 2, 3, 4, 5],
    });
    expect(eta.current()).toEqual({
      stops: [
        { seq: 1, s: 150 },
        { seq: 2, s: 510 },
      ],
      campus_s: 1020,
      src: 'model',
    });
  });

  it('waits at the drop-offs too on a trip from the campus', async () => {
    const { eta } = setup([
      [1, 'dropoff', 100],
      [2, 'destination', 200],
    ]);
    eta.observe(SESSION, at(33.9), false);
    await flush();
    expect(eta.current()).toEqual({ stops: [{ seq: 1, s: 150 }], src: 'model' });
    const two = setup([
      [1, 'dropoff', 100],
      [2, 'dropoff', 200],
    ]);
    two.eta.observe(SESSION, at(33.9), false);
    await flush();
    expect(two.eta.current().stops[1]).toEqual({ seq: 2, s: 510 });
  });

  it('counts down between answers and after a failed one, never below zero', async () => {
    const { eta, call, clock } = setup();
    eta.observe(SESSION, at(33.9), false);
    await flush();
    call.mockResolvedValue({ data: null, error: { code: 'network' } } as never);
    clock.now += 200_000;
    eta.observe(SESSION, at(33.9), false);
    await flush();
    expect(eta.current().stops).toEqual([
      { seq: 1, s: 0 },
      { seq: 2, s: 310 },
    ]);
    expect(eta.current().campus_s).toBe(820);
  });

  it('asks again after 60 s or 500 m, one call at a time', async () => {
    const { eta, call, clock } = setup();
    eta.observe(SESSION, at(33.9), false);
    eta.observe(SESSION, at(33.95), false); // one is in flight
    await flush();
    clock.now += 59_000;
    eta.observe(SESSION, at(33.901), false); // about 110 m
    expect(call).toHaveBeenCalledTimes(1);
    eta.observe(SESSION, at(33.906), false); // about 670 m
    await flush();
    expect(call).toHaveBeenCalledTimes(2);
    clock.now += 60_000;
    eta.observe(SESSION, at(33.906), false);
    expect(call).toHaveBeenCalledTimes(3);
  });

  it('asks at once for a new session and forgets the old times', async () => {
    const { eta, call } = setup();
    eta.observe(SESSION, at(33.9), false);
    await flush();
    call.mockReturnValue(new Promise(() => undefined));
    eta.observe('a3a00000-0000-4000-8000-000000000002', at(33.9), false);
    expect(call).toHaveBeenCalledTimes(2);
    expect(eta.current()).toEqual({ stops: [], src: 'model' });
  });

  it('uses the observed pace after five minutes on the road', async () => {
    const { eta, call, clock } = setup([[null, 'campus', 1000]]);
    eta.observe(SESSION, at(33.9), true);
    await flush();
    // 400 s later, 200 free-flow seconds covered: the car is at pace 2.0
    call.mockResolvedValue(answer([[null, 'campus', 800]]));
    clock.now += 400_000;
    eta.observe(SESSION, at(33.93), true);
    await flush();
    expect(eta.current()).toEqual({ stops: [], campus_s: 1600, src: 'pace' });
  });

  it('keeps the factor while the car has not left the start zone', async () => {
    const { eta, call, clock } = setup([[null, 'campus', 1000]]);
    eta.observe(SESSION, at(33.9), false);
    await flush();
    call.mockResolvedValue(answer([[null, 'campus', 800]]));
    clock.now += 400_000;
    eta.observe(SESSION, at(33.93), false);
    await flush();
    expect(eta.current()).toEqual({ stops: [], campus_s: 1200, src: 'model' });
  });

  it('learns no pace from the wait at a pickup', async () => {
    const legs = (first: number, campus: number): Legs => [
      [1, 'pickup', first],
      [null, 'campus', campus],
    ];
    const { eta, call, clock } = setup(legs(300, 1200));
    eta.observe(SESSION, at(33.9), true);
    await flush();
    const step = async (next: Legs, lat: number) => {
      call.mockResolvedValue(answer(next));
      clock.now += 60_000;
      eta.observe(SESSION, at(lat), true);
      await flush();
    };
    for (let i = 1; i <= 5; i += 1) await step(legs(300 - 60 * i, 1200), 33.9 + i * 0.006);
    for (let i = 0; i < 5; i += 1) await step(legs(0, 1200), 33.93);
    await step([[null, 'campus', 1200]], 33.93);
    expect(eta.current()).toEqual({ stops: [], campus_s: 1200, src: 'pace' });
  });

  it('does not carry the wait at one pickup over to the next stop', async () => {
    const { eta, call, clock } = setup([
      [1, 'pickup', 0],
      [2, 'pickup', 300],
      [null, 'campus', 600],
    ]);
    eta.observe(SESSION, at(33.9), true);
    await flush();
    const step = async (next: Legs, ms: number, lat: number) => {
      call.mockResolvedValue(answer(next));
      clock.now += ms;
      eta.observe(SESSION, at(lat), true);
      await flush();
    };
    const second: Legs = [
      [2, 'pickup', 300],
      [null, 'campus', 600],
    ];
    await step(
      [
        [1, 'pickup', 0],
        [2, 'pickup', 300],
        [null, 'campus', 600],
      ],
      60_000,
      33.9,
    );
    await step(second, 60_000, 33.9); // marked boarded while still
    await step([[null, 'campus', 240]], 720_000, 33.93); // 660 s of road and one dwell
    expect(eta.current()).toEqual({ stops: [], campus_s: 240, src: 'pace' });
  });

  it('learns no pace from a wait that goes on after an early boarded tap', async () => {
    const { eta, call, clock } = setup([
      [1, 'pickup', 0],
      [null, 'campus', 600],
    ]);
    eta.observe(SESSION, at(33.9), true);
    await flush();
    const step = async (campus: number, ms: number, lat: number) => {
      call.mockResolvedValue(answer([[null, 'campus', campus]]));
      clock.now += ms;
      eta.observe(SESSION, at(lat), true);
      await flush();
    };
    await step(600, 60_000, 33.9); // marked boarded, the car still waits
    for (let i = 0; i < 5; i += 1) await step(600, 60_000, 33.9);
    await step(60, 540_000, 33.93);
    expect(eta.current()).toEqual({ stops: [], campus_s: 60, src: 'pace' });
  });

  it('learns a crawl that starts right after a stop as traffic', async () => {
    const { eta, call, clock } = setup([
      [1, 'pickup', 0],
      [null, 'campus', 600],
    ]);
    eta.observe(SESSION, at(33.9), true);
    await flush();
    const step = async (campus: number) => {
      call.mockResolvedValue(answer([[null, 'campus', campus]], 1));
      clock.now += 60_000;
      eta.observe(SESSION, at(33.9), true);
      await flush();
    };
    await step(600); // boarded, not moved yet
    for (let i = 1; i <= 12; i += 1) await step(600 - 10 * i);
    expect(eta.current()).toEqual({ stops: [], campus_s: 1440, src: 'pace' }); // 480 s of road at 3.0
  });

  it('takes one dwell off the road time when a stop was passed without standing at it', async () => {
    const { eta, call, clock } = setup([
      [1, 'pickup', 200],
      [null, 'campus', 800],
    ]);
    eta.observe(SESSION, at(33.9), true);
    await flush();
    call.mockResolvedValue(answer([[null, 'campus', 600]]));
    clock.now += 460_000;
    eta.observe(SESSION, at(33.93), true);
    await flush();
    // 460 s less the 60 s wait, over 400 s of road: pace 1.0
    expect(eta.current()).toEqual({ stops: [], campus_s: 600, src: 'pace' });
  });

  it('learns no pace before five minutes, or from less than a minute of road', async () => {
    for (const [ms, left] of [
      [299_000, 500],
      [600_000, 950],
    ] as const) {
      const { eta, call, clock } = setup([[null, 'campus', 1000]]);
      eta.observe(SESSION, at(33.9), true);
      await flush();
      call.mockResolvedValue(answer([[null, 'campus', left]]));
      clock.now += ms;
      eta.observe(SESSION, at(33.93), true);
      await flush();
      expect(eta.current().src).toBe('model');
    }
  });

  it('drops the late answer of a session that rotated, and aborts its call', async () => {
    const { eta, call } = setup();
    let late: (value: ReturnType<typeof answer>) => void = () => undefined;
    call.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    eta.observe(SESSION, at(33.9), false);
    call.mockReturnValue(new Promise(() => undefined));
    eta.observe('a3a00000-0000-4000-8000-000000000002', at(33.9), false);
    expect(call.mock.calls[0]?.[1].aborted).toBe(true);
    late(answer([[null, 'campus', 100]]));
    await flush();
    expect(eta.current()).toEqual({ stops: [], src: 'model' });
  });

  it('stop aborts the call in flight and forgets the times; nothing more is asked', async () => {
    const { eta, call, clock } = setup();
    eta.observe(SESSION, at(33.9), false);
    await flush();
    call.mockReturnValue(new Promise(() => undefined));
    clock.now += 60_000;
    eta.observe(SESSION, at(33.9), false);
    eta.stop();
    expect(call.mock.calls[1]?.[1].aborted).toBe(true);
    expect(eta.current()).toEqual({ stops: [], src: 'model' });
    clock.now += 60_000;
    eta.observe(SESSION, at(33.9), false);
    expect(call).toHaveBeenCalledTimes(2);
  });
});
