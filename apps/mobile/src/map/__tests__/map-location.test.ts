// Location is asked once, the first time a map opens, never at app start (Q8b, the student's answer of
// Wed 9 Dec 2026); a refusal leaves the map working (08 §16.2: foreground only, just in time).
import {
  type ExplainLocation,
  locateMe,
  locationOnMapOpen,
  type MapLocationPorts,
} from '../map-location';

function ports(over: Partial<MapLocationPorts> = {}, asked = false, cont = true) {
  const calls: string[] = [];
  const explain: ExplainLocation = () => {
    calls.push('explain');
    return Promise.resolve(cont);
  };
  let wasAsked = asked;
  const p: MapLocationPorts = {
    wasAsked: () => {
      calls.push('wasAsked');
      return Promise.resolve(wasAsked);
    },
    markAsked: () => {
      calls.push('markAsked');
      wasAsked = true;
      return Promise.resolve();
    },
    request: () => {
      calls.push('request');
      return Promise.resolve(true);
    },
    check: () => {
      calls.push('check');
      return Promise.resolve(true);
    },
    position: () => {
      calls.push('position');
      return Promise.resolve({ lat: 33.9, lng: 35.5, accuracyM: 20 });
    },
    ...over,
  };
  return { p, calls, explain };
}

describe('locationOnMapOpen', () => {
  it('asks the first time, after the explainer and Continue, recording the ask first', async () => {
    const { p, calls, explain } = ports();
    await expect(locationOnMapOpen(p, explain)).resolves.toBe('granted');
    expect(calls).toEqual(['wasAsked', 'markAsked', 'explain', 'request']);
  });

  it('never asks again on a later open: no explainer, no prompt, it only reads the answer', async () => {
    const { p, calls, explain } = ports({}, true);
    await expect(locationOnMapOpen(p, explain)).resolves.toBe('granted');
    expect(calls).toEqual(['wasAsked', 'check']);
  });

  it('Not now on the explainer shows no OS prompt and gives "refused"', async () => {
    const { p, calls, explain } = ports({}, false, false);
    await expect(locationOnMapOpen(p, explain)).resolves.toBe('refused');
    expect(calls).toEqual(['wasAsked', 'markAsked', 'explain']);
  });

  it('a refusal, now or earlier, gives "refused"', async () => {
    const now = ports({ request: () => Promise.resolve(false) });
    await expect(locationOnMapOpen(now.p, now.explain)).resolves.toBe('refused');
    const earlier = ports({ check: () => Promise.resolve(false) }, true);
    await expect(locationOnMapOpen(earlier.p, earlier.explain)).resolves.toBe('refused');
  });

  it('fails closed: a storage or permission error gives "refused" and no prompt after it', async () => {
    const storage = ports({ wasAsked: () => Promise.reject(new Error('disk')) });
    await expect(locationOnMapOpen(storage.p, storage.explain)).resolves.toBe('refused');
    expect(storage.calls).not.toContain('request');
    const mark = ports({ markAsked: () => Promise.reject(new Error('disk')) });
    await expect(locationOnMapOpen(mark.p, mark.explain)).resolves.toBe('refused');
    expect(mark.calls).not.toContain('request');
    const os = ports({ request: () => Promise.reject(new Error('os')) });
    await expect(locationOnMapOpen(os.p, os.explain)).resolves.toBe('refused');
  });

  it('two maps opening together show one prompt', async () => {
    let release: (granted: boolean) => void = () => undefined;
    const { p, calls, explain } = ports({
      request: () => {
        calls.push('request');
        return new Promise<boolean>((resolve) => (release = resolve));
      },
    });
    const first = locationOnMapOpen(p, explain);
    const second = locationOnMapOpen(p, explain);
    for (let i = 0; i < 20 && !calls.includes('request'); i += 1) await Promise.resolve();
    release(true);
    await expect(Promise.all([first, second])).resolves.toEqual(['granted', 'granted']);
    expect(calls.filter((c) => c === 'request')).toHaveLength(1);
  });
});

describe('locationOnMapOpen: the first grant', () => {
  it('tells the caller once when the OS grant was given just now, and not when it was already there', async () => {
    const fresh = jest.fn();
    const a = ports();
    await locationOnMapOpen(a.p, a.explain, fresh);
    expect(fresh).toHaveBeenCalledTimes(1);
    const later = jest.fn();
    const b = ports({}, true);
    await locationOnMapOpen(b.p, b.explain, later);
    expect(later).not.toHaveBeenCalled();
  });
});

// "Use my location" (05 §10.1): foreground, once, never stored or logged.
describe('locateMe', () => {
  it('with the permission already given, reads the position and shows no explainer', async () => {
    const { p, calls, explain } = ports();
    await expect(locateMe(p, explain)).resolves.toEqual({
      kind: 'found',
      point: { lat: 33.9, lng: 35.5 },
      approximate: false,
      fresh: false,
    });
    expect(calls).toEqual(['check', 'position']);
  });

  it('without it, explains, asks, and says the grant is new', async () => {
    const { p, calls, explain } = ports({ check: () => Promise.resolve(false) });
    await expect(locateMe(p, explain)).resolves.toMatchObject({ kind: 'found', fresh: true });
    expect(calls).toEqual(['explain', 'request', 'position']);
  });

  it('Not now on the explainer asks nothing more', async () => {
    const { p, calls, explain } = ports({ check: () => Promise.resolve(false) }, false, false);
    await expect(locateMe(p, explain)).resolves.toEqual({ kind: 'declined' });
    expect(calls).not.toContain('request');
  });

  it('a refused OS prompt is "off" (the S-PERM sheet), and the position is never read', async () => {
    const { p, calls, explain } = ports({
      check: () => Promise.resolve(false),
      request: () => Promise.resolve(false),
    });
    await expect(locateMe(p, explain)).resolves.toEqual({ kind: 'off' });
    expect(calls).not.toContain('position');
  });

  it('a permission with no position (location services off, or no fix in time) is "servicesOff"', async () => {
    const { p, explain } = ports({ position: () => Promise.resolve(null) });
    await expect(locateMe(p, explain)).resolves.toEqual({ kind: 'servicesOff' });
  });

  it('with services off, offers to turn them on, then reads once more', async () => {
    const enableServices = jest.fn(() => Promise.resolve(true));
    const position = jest
      .fn<Promise<{ lat: number; lng: number; accuracyM: number }>, []>()
      .mockResolvedValueOnce(null as never)
      .mockResolvedValueOnce({ lat: 33.9, lng: 35.5, accuracyM: 20 });
    const { p, explain } = ports({ position, enableServices });
    await expect(locateMe(p, explain)).resolves.toMatchObject({ kind: 'found' });
    expect(position).toHaveBeenCalledTimes(2);
  });

  it('when nothing was turned on, stays "servicesOff" without a second read', async () => {
    const position = jest.fn(() => Promise.resolve(null));
    const { p, explain } = ports({ position, enableServices: () => Promise.resolve(false) });
    await expect(locateMe(p, explain)).resolves.toEqual({ kind: 'servicesOff' });
    expect(position).toHaveBeenCalledTimes(1);
  });

  it('an error anywhere is "servicesOff", never a throw', async () => {
    const { p, explain } = ports({ position: () => Promise.reject(new Error('os')) });
    await expect(locateMe(p, explain)).resolves.toEqual({ kind: 'servicesOff' });
  });

  it('a position worse than 500 m is only approximate', async () => {
    const { p, explain } = ports({
      position: () => Promise.resolve({ lat: 33.9, lng: 35.5, accuracyM: 2500 }),
    });
    await expect(locateMe(p, explain)).resolves.toMatchObject({ approximate: true });
  });

  it('shares one OS request with the map’s open-time ask, so Android is never asked twice at once', async () => {
    let release: (granted: boolean) => void = () => undefined;
    let requests = 0;
    const { p, explain } = ports({
      check: () => Promise.resolve(false),
      request: () => {
        requests += 1;
        return new Promise<boolean>((resolve) => (release = resolve));
      },
    });
    const open = locationOnMapOpen(p, explain);
    const tap = locateMe(p, explain);
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    release(true);
    await expect(Promise.all([open, tap])).resolves.toMatchObject([
      'granted',
      { kind: 'found', fresh: true },
    ]);
    expect(requests).toBe(1);
  });
});
