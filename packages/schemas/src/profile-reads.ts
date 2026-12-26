// Two reads of B26 (02 §7.1; 05 M35, M44): get_person_card(p_user_id), another member's card inside the caller's
// ride context, and list_faculties(), the active faculties for M44's optional picker. Built by
// 20261128120000_b26_profile.sql. The card keeps only what M35 shows: the earned mark is the boolean `verified`
// alone (S0-35, S0-38), and no e-mail, role, badge, campus or date about the mark is read even if the server
// ever sent one (08 §6.4; 02 §7.1's "never" column). A malformed answer is null.
import { z } from 'zod';

/** The faculty_kind enum (02 §6.1.9), in its order. */
export const FACULTY_KINDS = ['faculty', 'school', 'institute', 'service'] as const;

export type FacultyKind = (typeof FACULTY_KINDS)[number];

/** Another member's card (05 M35). The faculty is the one the member chose, or null (S0-20, S0-36). */
export interface PersonCard {
  id: string;
  firstName: string;
  lastName: string;
  /** The earned ✓ Verified milestone; nothing is shown when false. */
  verified: boolean;
  faculty: { code: string; name: string } | null;
  isDemo: boolean;
  /** X4, absent while the extra is off: the counts behind the three neutral lines. */
  reliability?: { lateCancellations: number; noShows: number; lateArrivals: number };
  /** X4, absent while the extra is off; null under the server's minimum number of ratings. */
  rating?: { average: number; count: number } | null;
}

/** One active faculty, school, institute or PSG service, as M44's picker lists it. */
export interface Faculty {
  /** Also the i18n key's suffix, `faculty.<code>`. */
  code: string;
  name: string;
  kind: FacultyKind;
  /** Informative only; null when the row names no campus. */
  campusId: string | null;
}

// The table's own check (02 §6.1.9), so a code is always safe as a key suffix.
const code = z.string().regex(/^[A-Z0-9_]{2,16}$/);
const name = z.string().min(1);

const card = z.object({
  id: z.uuid(),
  first_name: name,
  last_name: name,
  verified: z.boolean(),
  faculty: z.object({ code, name }).nullable(),
  is_demo: z.boolean(),
  reliability: z
    .object({
      late_cancellations: z.int().min(0),
      no_shows: z.int().min(0),
      late_arrivals: z.int().min(0),
    })
    .optional(),
  rating: z
    .object({ average: z.number().min(1).max(5), count: z.int().min(1) })
    .nullable()
    .optional(),
});

const faculties = z.array(
  z.object({
    code,
    name,
    kind: z.enum(FACULTY_KINDS),
    campus_id: z.uuid().nullable(),
  }),
);

export function parsePersonCard(answer: unknown): PersonCard | null {
  const parsed = card.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    id: d.id,
    firstName: d.first_name,
    lastName: d.last_name,
    verified: d.verified,
    faculty: d.faculty === null ? null : { code: d.faculty.code, name: d.faculty.name },
    isDemo: d.is_demo,
    ...(d.reliability === undefined
      ? {}
      : {
          reliability: {
            lateCancellations: d.reliability.late_cancellations,
            noShows: d.reliability.no_shows,
            lateArrivals: d.reliability.late_arrivals,
          },
        }),
    ...(d.rating === undefined ? {} : { rating: d.rating }),
  };
}

/** The list in the server's order (sort, then name); an empty list is []. */
export function parseFaculties(answer: unknown): readonly Faculty[] | null {
  const parsed = faculties.safeParse(answer);
  if (!parsed.success) return null;
  return parsed.data.map((f) => ({
    code: f.code,
    name: f.name,
    kind: f.kind,
    campusId: f.campus_id,
  }));
}
