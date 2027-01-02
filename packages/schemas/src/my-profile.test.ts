// get_my_profile()'s answer (B26; 02 §7.1; 05 M15, M44; 08 §6.3): the caller's own profile, which
// update_my_profile also returns. The answer is parsed before use: a malformed one is null, and the parsed value
// keeps only the nine fields the migration builds, so a badge, a role, a status or the Verified date the server
// might add never reaches the app (02 §5.5: the mark leaves the database only as the boolean `verified`).
import { describe, expect, it } from 'vitest';
import { parseMyProfile } from './my-profile.ts';

// The shape the migration builds (20261128120000_b26_profile.sql), for the fictitious persona U-ACC.
const answer = {
  id: '5b000000-0000-4000-8000-000000000002',
  first_name: 'Maya',
  last_name: 'Khoury',
  email: 'maya.khoury@net.demo.usj.test',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  home_campus_id: 'a2800000-0000-4000-8000-000000000001',
  is_demo: false,
};

describe('parseMyProfile', () => {
  it("reads a member's own profile, with a faculty and a home campus", () => {
    expect(parseMyProfile(answer)).toEqual({
      id: '5b000000-0000-4000-8000-000000000002',
      firstName: 'Maya',
      lastName: 'Khoury',
      email: 'maya.khoury@net.demo.usj.test',
      verified: true,
      faculty: { code: 'FTEST', name: 'Faculty of Testing' },
      homeCampusId: 'a2800000-0000-4000-8000-000000000001',
      isDemo: false,
      hasPhoto: false,
    });
  });

  it('has a photo only when the answer says so (B58, has_photo)', () => {
    expect(parseMyProfile({ ...answer, has_photo: true })?.hasPhoto).toBe(true);
    expect(parseMyProfile({ ...answer, has_photo: false })?.hasPhoto).toBe(false);
    expect(parseMyProfile({ ...answer, has_photo: 'true' })).toBeNull();
  });

  it('reads a profile with no faculty and no home campus (both optional, null clears)', () => {
    const profile = parseMyProfile({
      ...answer,
      verified: false,
      faculty: null,
      home_campus_id: null,
    });
    expect(profile?.faculty).toBeNull();
    expect(profile?.homeCampusId).toBeNull();
    expect(profile?.verified).toBe(false);
  });

  it('keeps no badge, role, status or Verified date, even when the answer carries them', () => {
    const profile = parseMyProfile({
      ...answer,
      badge: 'student',
      role: 'moderator',
      status: 'active',
      verified_at: '2026-11-20T08:00:00+00:00',
      faculty: { ...answer.faculty, kind: 'faculty', campus_id: answer.home_campus_id },
    });
    expect(profile).not.toBeNull();
    expect(Object.keys(profile ?? {}).sort()).toEqual([
      'email',
      'faculty',
      'firstName',
      'hasPhoto',
      'homeCampusId',
      'id',
      'isDemo',
      'lastName',
      'verified',
    ]);
    expect(profile?.faculty).toEqual({ code: 'FTEST', name: 'Faculty of Testing' });
    const text = JSON.stringify(profile);
    for (const dropped of ['student', 'moderator', 'active', '2026-11-20', 'kind', 'campus_id']) {
      expect(text).not.toContain(dropped);
    }
  });

  it('refuses an id or a home campus that is not a uuid', () => {
    expect(parseMyProfile({ ...answer, id: 'not-a-uuid' })).toBeNull();
    expect(parseMyProfile({ ...answer, id: 42 })).toBeNull();
    expect(parseMyProfile({ ...answer, home_campus_id: 'CST' })).toBeNull();
    expect(parseMyProfile({ ...answer, home_campus_id: '' })).toBeNull();
  });

  it('refuses a missing field', () => {
    for (const key of Object.keys(answer)) {
      const partial = Object.fromEntries(Object.entries(answer).filter(([k]) => k !== key));
      expect(parseMyProfile(partial)).toBeNull();
    }
  });

  it('refuses a `verified` or an `is_demo` that is not a boolean', () => {
    for (const value of ['true', 1, null, 'yes']) {
      expect(parseMyProfile({ ...answer, verified: value })).toBeNull();
      expect(parseMyProfile({ ...answer, is_demo: value })).toBeNull();
    }
  });

  it('refuses an empty name, an e-mail that is not one, or a faculty without its code or name', () => {
    expect(parseMyProfile({ ...answer, first_name: '' })).toBeNull();
    expect(parseMyProfile({ ...answer, last_name: null })).toBeNull();
    expect(parseMyProfile({ ...answer, email: 'maya.khoury' })).toBeNull();
    expect(parseMyProfile({ ...answer, email: null })).toBeNull();
    // The identity row's own rule (B09): one @, no space. A space or a second @ is refused, but an accented
    // local part the server holds is kept, though zod's stricter email would refuse it.
    expect(parseMyProfile({ ...answer, email: 'maya khoury@net.demo.usj.test' })).toBeNull();
    expect(parseMyProfile({ ...answer, email: 'maya@khoury@net.demo.usj.test' })).toBeNull();
    expect(parseMyProfile({ ...answer, email: 'léa.azar@net.demo.usj.test' })?.email).toBe(
      'léa.azar@net.demo.usj.test',
    );
    expect(parseMyProfile({ ...answer, faculty: { code: 'FTEST' } })).toBeNull();
    expect(
      parseMyProfile({ ...answer, faculty: { code: '', name: 'Faculty of Testing' } }),
    ).toBeNull();
    expect(parseMyProfile({ ...answer, faculty: 'FTEST' })).toBeNull();
  });

  it('refuses what is not an object', () => {
    for (const value of [null, undefined, [], 'profile', 1, true]) {
      expect(parseMyProfile(value)).toBeNull();
    }
  });
});
