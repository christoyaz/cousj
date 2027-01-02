// get_my_profile()'s answer (B26; 02 §7.1; 05 M15, M44; 08 §6.3): the caller's own profile, built by
// 20261128120000_b26_profile.sql. update_my_profile ends with `return public.get_my_profile()`, so this one
// parser reads both answers. The parsed value keeps only the eight fields the migration builds: an unknown key
// is dropped, so a badge, a role, a status or the Verified date (02 §5.5: the mark leaves the database only as
// the boolean `verified`) never reaches the app, even if the server one day sends it. A malformed answer is null.
import { z } from 'zod';

/** The faculty the member added on its own profile (05 M44; optional, shown on the person card only). */
export interface MyFaculty {
  code: string;
  name: string;
}

/** The caller's own profile, as the app uses it (05 M15, M44). */
export interface MyProfile {
  id: string;
  /** The name is the IdP's: the member cannot edit it (S0-124). */
  firstName: string;
  lastName: string;
  /**
   * The member's own USJ e-mail, from its identity row (S0-124; 08 §6.3: never shown to another member).
   * Personal data: never log it, never put it in an error report, a breadcrumb or a URL.
   */
  email: string;
  /** The ✓ Verified milestone (S0-38): shown when true, nothing when false. */
  verified: boolean;
  /** null until the member adds one. */
  faculty: MyFaculty | null;
  /** The member's own campus (S0-124), only ever returned to the member; null until it picks one. */
  homeCampusId: string | null;
  isDemo: boolean;
  /** A photo exists and features.photos is on (B58); its link comes from get-media-url. */
  hasPhoto: boolean;
}

// The identity row's own check (identity_links.email, B09): one @, no space; the server holds the real rule.
const email = z.string().regex(/^[^@\s]+@[^@\s]+$/);

const schema = z.object({
  id: z.uuid(),
  first_name: z.string().min(1),
  last_name: z.string().min(1),
  email,
  verified: z.boolean(),
  faculty: z.object({ code: z.string().min(1), name: z.string().min(1) }).nullable(),
  home_campus_id: z.uuid().nullable(),
  is_demo: z.boolean(),
  // Absent from a server older than B58's migration: no photo.
  has_photo: z.boolean().optional(),
});

/** Never throws; null when the answer is malformed. */
export function parseMyProfile(answer: unknown): MyProfile | null {
  const parsed = schema.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    id: d.id,
    firstName: d.first_name,
    lastName: d.last_name,
    email: d.email,
    verified: d.verified,
    faculty: d.faculty === null ? null : { code: d.faculty.code, name: d.faculty.name },
    homeCampusId: d.home_campus_id,
    isDemo: d.is_demo,
    hasPhoto: d.has_photo ?? false,
  };
}
