// The answers of the console's four reference data calls (B45; 06 §10).
import { describe, expect, it } from 'vitest';
import {
  parseAdminFaculties,
  parseAdminFaculty,
  parseAdminLegalVersion,
  parseAdminLegalVersions,
} from './admin-reference.ts';

const faculty = {
  code: 'FI',
  name: 'Faculty of Engineering',
  kind: 'faculty',
  campus_id: null,
  active: true,
  sort: 1,
};
const version = {
  kind: 'charter',
  version: 'charter@v1',
  title: 'Charter',
  requires_reacceptance: true,
  published_at: '2026-12-23T10:00:00+00:00',
};

describe('the reference data parsers', () => {
  it('reads a faculty and a list of them', () => {
    expect(parseAdminFaculty(faculty)).toEqual(faculty);
    expect(parseAdminFaculties([faculty])).toEqual([faculty]);
  });

  it('reads a legal version, a draft too, and a list', () => {
    expect(parseAdminLegalVersion(version)).toEqual(version);
    expect(parseAdminLegalVersions([{ ...version, published_at: null }])).toHaveLength(1);
  });

  it('is null for an unknown kind or a missing field', () => {
    expect(parseAdminFaculty({ ...faculty, kind: 'club' })).toBeNull();
    expect(parseAdminFaculties({ rows: [faculty] })).toBeNull();
    expect(parseAdminLegalVersion({ ...version, title: undefined })).toBeNull();
    expect(parseAdminLegalVersions([{ ...version, kind: 'terms' }])).toBeNull();
  });
});
