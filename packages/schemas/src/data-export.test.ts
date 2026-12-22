// The data export's two answers (B43 part 4a; 05 M60; 03 §4.10): get_data_export()'s read of the caller's
// export and the export-my-data function's answer. A malformed answer is null, never a partial value, and a
// link that is not https is refused.
import { describe, expect, it } from 'vitest';
import { parseDataExportRead, parseExportFile } from './data-export.ts';

const ID = 'e4300000-0000-4000-8000-0000000000aa';
const row = {
  export_id: ID,
  status: 'ready',
  requested_at: '2026-12-22T10:00:00+00:00',
  ready_at: '2026-12-22T10:00:05+00:00',
  expires_at: '2026-12-23T10:00:05+00:00',
};

describe('parseDataExportRead', () => {
  it('reads the latest export and when the next may be asked', () => {
    expect(
      parseDataExportRead({ export: row, next_allowed_at: '2026-12-23T10:00:00+00:00' }),
    ).toEqual({
      export: {
        exportId: ID,
        status: 'ready',
        requestedAt: '2026-12-22T10:00:00+00:00',
        readyAt: '2026-12-22T10:00:05+00:00',
        expiresAt: '2026-12-23T10:00:05+00:00',
      },
      nextAllowedAt: '2026-12-23T10:00:00+00:00',
    });
  });

  it('reads no export at all, and an export that is only preparing', () => {
    expect(parseDataExportRead({ export: null, next_allowed_at: null })).toEqual({
      export: null,
      nextAllowedAt: null,
    });
    const preparing = { ...row, status: 'preparing', ready_at: null, expires_at: null };
    expect(parseDataExportRead({ export: preparing, next_allowed_at: null })?.export).toMatchObject(
      {
        status: 'preparing',
        readyAt: null,
        expiresAt: null,
      },
    );
  });

  it('refuses a status that is not one of the four, a ready export without its times, and junk', () => {
    expect(
      parseDataExportRead({ export: { ...row, status: 'building' }, next_allowed_at: null }),
    ).toBeNull();
    expect(
      parseDataExportRead({ export: { ...row, expires_at: null }, next_allowed_at: null }),
    ).toBeNull();
    expect(
      parseDataExportRead({ export: { ...row, ready_at: null }, next_allowed_at: null }),
    ).toBeNull();
    expect(
      parseDataExportRead({ export: { ...row, export_id: 'x' }, next_allowed_at: null }),
    ).toBeNull();
    expect(parseDataExportRead({ export: row })).toBeNull();
    expect(parseDataExportRead('<html>')).toBeNull();
    expect(parseDataExportRead(null)).toBeNull();
  });
});

describe('parseExportFile', () => {
  const ready = {
    export_id: ID,
    status: 'ready',
    url: 'https://api.cousj.test/storage/v1/object/sign/exports/u/e.zip?token=t',
    url_expires_at: '2026-12-22T10:15:00.000Z',
    expires_at: '2026-12-23T10:00:05+00:00',
  };

  it('reads a ready export with its link, and a failed one', () => {
    expect(parseExportFile(ready)).toEqual({
      status: 'ready',
      exportId: ID,
      url: ready.url,
      urlExpiresAt: '2026-12-22T10:15:00.000Z',
      expiresAt: '2026-12-23T10:00:05+00:00',
    });
    expect(parseExportFile({ export_id: ID, status: 'failed' })).toEqual({
      status: 'failed',
      exportId: ID,
    });
  });

  it('refuses a link that is not https, an unknown status and a ready answer without a link', () => {
    expect(parseExportFile({ ...ready, url: 'http://api.cousj.test/x' })).toBeNull();
    expect(parseExportFile({ ...ready, url: 'javascript:alert(1)' })).toBeNull();
    expect(parseExportFile({ ...ready, url: undefined })).toBeNull();
    expect(parseExportFile({ export_id: ID, status: 'preparing' })).toBeNull();
    expect(parseExportFile({ ...ready, export_id: 'nope' })).toBeNull();
    expect(parseExportFile(null)).toBeNull();
  });
});

describe('the link and the times', () => {
  const ready = {
    export_id: ID,
    status: 'ready',
    url: 'https://api.cousj.test/storage/v1/object/sign/exports/u/e.zip?token=t',
    url_expires_at: '2026-12-22T10:15:00.000Z',
    expires_at: '2026-12-23T10:00:05+00:00',
  };

  it('refuses a link with credentials, another path, no https or a huge one', () => {
    for (const url of [
      'https://user:pw@api.cousj.test/storage/v1/object/sign/exports/u/e.zip?token=t',
      'https://api.cousj.test@evil.test/storage/v1/object/sign/exports/u/e.zip?token=t',
      'https://evil.test/anything',
      'https://api.cousj.test/storage/v1/object/public/exports/u/e.zip',
      `https://api.cousj.test/storage/v1/object/sign/exports/${'a'.repeat(2100)}`,
      'https://:pw@api.cousj.test/storage/v1/object/sign/exports/u/e.zip',
      'https://evil.test/?x=/storage/v1/object/sign/exports/',
      'https://api.cousj.test/storage/v1/object/sign/avatars/u/e.zip',
      'https://api.cousj.test/storage/v1/object/sign/exports/../../x',
      'https:\\\\evil.test\\storage\\v1\\object\\sign\\exports\\x',
      'https://a.test\\storage\\v1\\object\\sign\\exports\\@evil.test/x',
      'https:api.cousj.test/storage/v1/object/sign/exports/u/e.zip',
    ]) {
      expect(parseExportFile({ ...ready, url }), url.slice(0, 60)).toBeNull();
    }
  });

  it('accepts a link of realistic length, with a port', () => {
    const url = `https://api.cousj.test:8443/storage/v1/object/sign/exports/u/e.zip?token=${'t'.repeat(500)}`;
    expect(parseExportFile({ ...ready, url })?.status).toBe('ready');
  });

  it('refuses a time that is not an instant, in every place one is read', () => {
    expect(parseExportFile({ ...ready, url_expires_at: 'soon' })).toBeNull();
    expect(parseExportFile({ ...ready, expires_at: 'tomorrow' })).toBeNull();
    expect(parseExportFile({ export_id: 'nope', status: 'failed' })).toBeNull();
    const row = {
      export_id: ID,
      status: 'preparing',
      requested_at: '2026-12-22T10:00:00+00:00',
      ready_at: null,
      expires_at: null,
    };
    expect(
      parseDataExportRead({ export: { ...row, requested_at: 'x' }, next_allowed_at: null }),
    ).toBeNull();
    expect(parseDataExportRead({ export: row, next_allowed_at: 'later' })).toBeNull();
    expect(
      parseDataExportRead({ export: { ...row, ready_at: 'x' }, next_allowed_at: null }),
    ).toBeNull();
    expect(
      parseDataExportRead({ export: { ...row, expires_at: 'x' }, next_allowed_at: null }),
    ).toBeNull();
  });

  it('reads an expired and a failed export', () => {
    for (const status of ['expired', 'failed']) {
      const row = {
        export_id: ID,
        status,
        requested_at: '2026-12-22T10:00:00+00:00',
        ready_at: null,
        expires_at: null,
      };
      expect(parseDataExportRead({ export: row, next_allowed_at: null })?.export?.status).toBe(
        status,
      );
    }
  });
});
