// Home's default camera (04 §4.5): the member's point is rounded to 2 decimals (about 1.1 km) before it is
// framed, the framing zoom stays inside 9 to 13, and the nearest campus is the one the position is fitted with.
/* eslint-disable no-restricted-syntax -- ViewPadding is the camera's physical padding, not a style. */
import { HOME_ZOOM_MAX, HOME_ZOOM_MIN, fitFrame, nearestCampus, roundArea } from '../home-frame';

const VIEWPORT = { width: 400, height: 800 };
const NO_PADDING = { top: 0, bottom: 0, left: 0, right: 0 };

describe('roundArea', () => {
  it('rounds both coordinates to 2 decimals', () => {
    expect(roundArea({ lat: 33.88861, lng: 35.49549 })).toEqual({ lat: 33.89, lng: 35.5 });
    expect(roundArea({ lat: 33.004, lng: 35.006 })).toEqual({ lat: 33, lng: 35.01 });
  });
});

describe('nearestCampus', () => {
  const csm = { id: 'csm', at: { lat: 33.89, lng: 35.5 } };
  const csz = { id: 'csz', at: { lat: 33.85, lng: 35.9 } };
  it('gives the closest campus, and nothing for no campus', () => {
    expect(nearestCampus({ lat: 33.86, lng: 35.85 }, [csm, csz])).toBe(csz);
    expect(nearestCampus({ lat: 33.9, lng: 35.49 }, [csz, csm])).toBe(csm);
    expect(nearestCampus({ lat: 33.9, lng: 35.49 }, [])).toBeNull();
  });
});

describe('fitFrame', () => {
  it('centres between the points', () => {
    const frame = fitFrame(
      [
        { lat: 33.8, lng: 35.4 },
        { lat: 33.9, lng: 35.6 },
      ],
      VIEWPORT,
      NO_PADDING,
    );
    expect(frame.center.lng).toBeCloseTo(35.5, 6);
    expect(frame.center.lat).toBeCloseTo(33.85, 2);
  });

  it('fits the box inside the part the padding leaves free', () => {
    const a = { lat: 33.8, lng: 35.4 };
    const b = { lat: 33.82, lng: 35.5 };
    const wide = fitFrame([a, b], VIEWPORT, NO_PADDING);
    const narrow = fitFrame([a, b], VIEWPORT, { top: 0, bottom: 0, left: 100, right: 100 });
    // Width 400 over 0.1 degree east-west: 512 * 2^z * (0.1 / 360) = 400 at z = 1.5 + log2(...) ~ 10.5
    expect(wide.zoom).toBeCloseTo(Math.log2(400 / 512 / (0.1 / 360)), 3);
    expect(narrow.zoom).toBeCloseTo(wide.zoom - 1, 3);
  });

  it('keeps the zoom between 9 and 13', () => {
    const near = fitFrame(
      [
        { lat: 33.89, lng: 35.5 },
        { lat: 33.89, lng: 35.5 },
      ],
      VIEWPORT,
      NO_PADDING,
    );
    expect(near.zoom).toBe(HOME_ZOOM_MAX);
    const far = fitFrame(
      [
        { lat: 33.0, lng: 35.0 },
        { lat: 34.5, lng: 36.5 },
      ],
      VIEWPORT,
      NO_PADDING,
    );
    expect(far.zoom).toBe(HOME_ZOOM_MIN);
    expect([HOME_ZOOM_MIN, HOME_ZOOM_MAX]).toEqual([9, 13]);
  });

  it('survives a viewport the padding swallows', () => {
    const frame = fitFrame(
      [
        { lat: 33.8, lng: 35.4 },
        { lat: 33.9, lng: 35.6 },
      ],
      { width: 100, height: 100 },
      { top: 96, bottom: 320, left: 48, right: 48 },
    );
    expect(frame.zoom).toBe(HOME_ZOOM_MIN);
  });
});
