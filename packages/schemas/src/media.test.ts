// Profile photos (B58; review-log X1-8, X1-9): what media-upload and get-media-url answer.
import { describe, expect, it } from 'vitest';
import { parseAvatarLink, parsePhotoUpload } from './media.ts';

const link = {
  url: 'https://api.example.test/storage/v1/object/sign/avatars/a/b.jpg?token=t',
  expires_at: '2027-01-02T10:10:00.000Z',
  cache_key: 'a/b.jpg',
};

describe('parsePhotoUpload', () => {
  it('reads has_photo true', () => {
    expect(parsePhotoUpload({ has_photo: true })).toBe(true);
  });

  it.each([null, {}, { has_photo: false }, { has_photo: 'true' }, 'ok'])('refuses %o', (answer) => {
    expect(parsePhotoUpload(answer)).toBeNull();
  });
});

describe('parseAvatarLink', () => {
  it('reads the link, its end and its cache key', () => {
    expect(parseAvatarLink(link)).toEqual({
      url: link.url,
      expiresAt: link.expires_at,
      cacheKey: 'a/b.jpg',
    });
  });

  it('reads the picture itself, as a search row’s driver gets it', () => {
    const url = 'data:image/jpeg;base64,/9j/4A==';
    expect(parseAvatarLink({ ...link, url })?.url).toBe(url);
  });

  it.each([
    null,
    { ...link, url: 'data:text/html;base64,PGI+' },
    { ...link, url: 'file:///etc/passwd' },
    { ...link, url: 'content://x' },
    { ...link, expires_at: 'soon' },
    { ...link, cache_key: '' },
  ])('refuses %o', (answer) => {
    expect(parseAvatarLink(answer)).toBeNull();
  });
});
