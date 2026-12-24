// The console's reference data calls (B45; 06 §9.9, §10): the faculty list and the legal text versions, admin only.
// Each answer is parsed with @cousj/schemas and settles as the other calls do (first-run-reads.ts). The caller owns
// the time limit and passes its abort signal.
import {
  parseAdminFaculties,
  parseAdminFaculty,
  parseAdminLegalVersion,
  parseAdminLegalVersions,
  type AdminFaculty,
  type AdminLegalVersion,
  type FacultyKind,
  type LegalDocumentKind,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The keys a save may carry; only those present change. */
export interface FacultyFields {
  code: string;
  name?: string;
  kind?: FacultyKind;
  /** null clears it. */
  campus_id?: string | null;
  active?: boolean;
  sort?: number;
}

export interface PublishLegalInput {
  kind: LegalDocumentKind;
  version: string;
  title: string;
  body: string;
  reason: string;
}

type Call<Name extends string, Args> = {
  rpc(name: Name, args: Args): { abortSignal(signal: AbortSignal): Pending };
};

export type ListFacultiesClient = Call<'admin_list_faculties', Record<string, never>>;
export type UpsertFacultyClient = Call<
  'admin_upsert_faculty',
  { p_faculty: Record<string, string | number | boolean | null>; p_reason: string }
>;
export type ListLegalClient = Call<'admin_list_legal_documents', Record<string, never>>;
export type PublishLegalClient = Call<
  'admin_publish_legal_document',
  { p_kind: string; p_version: string; p_title: string; p_body_md: string; p_reason: string }
>;

export async function adminListFaculties(
  client: ListFacultiesClient,
  signal: AbortSignal,
): Promise<RpcResult<AdminFaculty[]>> {
  return settle(
    await client.rpc('admin_list_faculties', {}).abortSignal(signal),
    signal,
    parseAdminFaculties,
  );
}

export async function adminUpsertFaculty(
  client: UpsertFacultyClient,
  input: { faculty: FacultyFields; reason: string },
  signal: AbortSignal,
): Promise<RpcResult<AdminFaculty>> {
  const answer = await client
    .rpc('admin_upsert_faculty', { p_faculty: { ...input.faculty }, p_reason: input.reason })
    .abortSignal(signal);
  return settle(answer, signal, parseAdminFaculty);
}

export async function adminListLegalVersions(
  client: ListLegalClient,
  signal: AbortSignal,
): Promise<RpcResult<AdminLegalVersion[]>> {
  return settle(
    await client.rpc('admin_list_legal_documents', {}).abortSignal(signal),
    signal,
    parseAdminLegalVersions,
  );
}

export async function adminPublishLegal(
  client: PublishLegalClient,
  input: PublishLegalInput,
  signal: AbortSignal,
): Promise<RpcResult<AdminLegalVersion>> {
  const answer = await client
    .rpc('admin_publish_legal_document', {
      p_kind: input.kind,
      p_version: input.version,
      p_title: input.title,
      p_body_md: input.body,
      p_reason: input.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseAdminLegalVersion);
}
