import { describe, expect, it } from 'vitest';
import { parseHomePoint } from './home-point.ts';

describe('parseHomePoint', () => {
  it('reads a stored point, or none', () => {
    expect(parseHomePoint({ home: { lat: 33.98, lng: 35.62 } })).toEqual({
      home: { lat: 33.98, lng: 35.62 },
    });
    expect(parseHomePoint({ home: null })).toEqual({ home: null });
  });

  it.each([
    ['no answer', null],
    ['no key', {}],
    ['half a point', { home: { lat: 33.98 } }],
    ['a point off the globe', { home: { lat: 91, lng: 35 } }],
    ['text for a number', { home: { lat: '33.98', lng: 35.62 } }],
  ])('refuses %s', (_, data) => {
    expect(parseHomePoint(data)).toBeNull();
  });
});
