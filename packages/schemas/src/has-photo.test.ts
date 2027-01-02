// B58: every parser of a person shown with an avatar keeps `has_photo` as hasPhoto, and only when true.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { hasPhotoShape, toHasPhoto } from './has-photo.ts';

const schema = z.object({ ...hasPhotoShape });

describe('has_photo', () => {
  it.each([
    [{ has_photo: true }, { hasPhoto: true }],
    [{ has_photo: false }, {}],
    [{}, {}],
  ])('reads %o as %o', (answer, expected) => {
    expect(toHasPhoto(schema.parse(answer))).toEqual(expected);
  });

  it('refuses another type', () => {
    expect(schema.safeParse({ has_photo: 'yes' }).success).toBe(false);
  });
});
