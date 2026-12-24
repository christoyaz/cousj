// The console's reference data (B45; 06 §9.9, §10): admin_list_faculties, admin_upsert_faculty,
// admin_list_legal_documents and admin_publish_legal_document. A legal text's body is never in these answers.
// A malformed answer is null.
import { z } from 'zod';
import { LEGAL_DOCUMENT_KINDS } from './legal-document.ts';
import { FACULTY_KINDS } from './profile-reads.ts';

const faculty = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(FACULTY_KINDS),
  campus_id: z.string().nullable(),
  active: z.boolean(),
  sort: z.number().int().nonnegative(),
});

const legalVersion = z.object({
  kind: z.enum(LEGAL_DOCUMENT_KINDS),
  version: z.string().min(1),
  title: z.string().min(1),
  requires_reacceptance: z.boolean(),
  published_at: z.iso.datetime({ offset: true }).nullable(),
});

export type AdminFaculty = z.infer<typeof faculty>;
export type AdminLegalVersion = z.infer<typeof legalVersion>;

const read = <T>(schema: z.ZodType<T>, answer: unknown): T | null => {
  const parsed = schema.safeParse(answer);
  return parsed.success ? parsed.data : null;
};

export const parseAdminFaculties = (answer: unknown): AdminFaculty[] | null =>
  read(z.array(faculty), answer);
export const parseAdminFaculty = (answer: unknown): AdminFaculty | null => read(faculty, answer);
export const parseAdminLegalVersions = (answer: unknown): AdminLegalVersion[] | null =>
  read(z.array(legalVersion), answer);
export const parseAdminLegalVersion = (answer: unknown): AdminLegalVersion | null =>
  read(legalVersion, answer);
