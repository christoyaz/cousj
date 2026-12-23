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
});
