// The privacy centre's reads and calls (B43; 09 §2.6): list_my_consents(), the Consents page's list (05 M59),
// and M60's three: get_data_export(), where the caller's export stands, and the export-my-data function, which
// builds the file (POST) and signs a ready export again (GET). The answer is parsed with @cousj/schemas before the
// caller sees it; a server error comes back parsed (03 §1.3), a malformed answer is the `unknown` error. The
// caller owns the time limit and passes its abort signal. functions-js resolves and never rejects: a non-2xx
// comes back as an error with the unread Response, a network fault or an abort as an error without one.
import {
  parseConsents,
  parseDataExportRead,
  parseExportFile,
  parsePrivacySummary,
  parseRpcError,
  type Consent,
  type DataExportRead,
  type ExportFile,
  type PrivacySummary,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';
import { transportError } from './transport-error.ts';

/** The part of a client listMyConsents uses; a SupabaseClient typed with the generated Database has it. */
export interface ConsentsClient {
  rpc(name: 'list_my_consents'): { abortSignal(signal: AbortSignal): Pending };
}

/** The caller's own consents, one per purpose (open to a suspended or banned member; not one being deleted). */
export async function listMyConsents(
  client: ConsentsClient,
  signal: AbortSignal,
): Promise<RpcResult<Consent[]>> {
  return settle(await client.rpc('list_my_consents').abortSignal(signal), signal, parseConsents);
}

/** The part of a client getPrivacySummary uses. */
export interface PrivacySummaryClient {
  rpc(name: 'get_privacy_summary'): { abortSignal(signal: AbortSignal): Pending };
}

/** The retention times "What CoUSJ keeps about you" shows (05 M58). */
export async function getPrivacySummary(
  client: PrivacySummaryClient,
  signal: AbortSignal,
): Promise<RpcResult<PrivacySummary>> {
  return settle(
    await client.rpc('get_privacy_summary').abortSignal(signal),
    signal,
    parsePrivacySummary,
  );
}

/** The part of a client getDataExport uses; a SupabaseClient typed with the generated Database has it. */
export interface DataExportClient {
  rpc(
    name: 'get_data_export',
    args: { p_export_id?: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The caller's export (the latest, or the one named) and when the next may be asked (05 M60). */
export async function getDataExport(
  client: DataExportClient,
  signal: AbortSignal,
  exportId?: string,
): Promise<RpcResult<DataExportRead>> {
  const args = exportId === undefined ? {} : { p_export_id: exportId };
  return settle(
    await client.rpc('get_data_export', args).abortSignal(signal),
    signal,
    // The export asked for is the export answered (the server lower-cases ids).
    (answer) => {
      const read = parseDataExportRead(answer);
      const named = read?.export?.exportId;
      return exportId !== undefined && named !== undefined && named !== exportId.toLowerCase()
        ? null
        : read;
    },
  );
}

/** The part of a SupabaseClient the export-my-data calls use. */
export interface ExportFunctionClient {
  functions: {
    invoke(
      name: string,
      options: { method: 'POST' | 'GET'; signal: AbortSignal },
    ): Promise<{ data: unknown; error: unknown; response?: Response }>;
  };
}

/** The error body: JSON when it is, else `{ message: <text> }` so a filter's page is told apart (05 §4.4); undefined when it could not be read. */
async function bodyOf(response: Response): Promise<unknown> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text };
  }
}

/** The function's own refusal is `{ code, detail }`: the RPC error body it stands for (03 §1.3). */
function asRpcBody(body: unknown): unknown {
  if (typeof body !== 'object' || body === null) return { message: '' };
  const { code, detail } = body as { code?: unknown; detail?: unknown };
  if (typeof code !== 'string') return body;
  return {
    message: code,
    details: detail === undefined ? null : JSON.stringify(detail),
    hint: `errors.${code}`,
  };
}

async function invokeExport(
  client: ExportFunctionClient,
  name: string,
  method: 'POST' | 'GET',
  signal: AbortSignal,
  asked?: string,
): Promise<RpcResult<ExportFile>> {
  const parse = (answer: unknown): ExportFile | null => {
    const file = parseExportFile(answer);
    return file !== null && asked !== undefined && file.exportId !== asked.toLowerCase()
      ? null
      : file;
  };
  const { data, error, response } = await client.functions.invoke(name, { method, signal });
  if (error !== null && error !== undefined) {
    if (response === undefined) return settle({ data: null, error, status: 0 }, signal, parse);
    // A filter's page or a transport fault first; else the function's own refusal, as the RPC error it stands for.
    const body = await bodyOf(response);
    // A body that could not be read (the connection dropped or the call was aborted): no answer came.
    if (body === undefined) return settle({ data: null, error, status: 0 }, signal, parse);
    return {
      data: null,
      error: transportError(body, response.status, signal) ?? parseRpcError(asRpcBody(body)),
    };
  }
  if (typeof data === 'string') {
    return settle({ data: null, error: { message: data }, status: 200 }, signal, parse);
  }
  return settle({ data, error: null, status: 200 }, signal, parse);
}

/**
 * Asks for the member's export and waits for the file (03 §4.10): `ready` with a 15-minute link, or `failed`. A
 * refusal comes back as its code (`rate_limited` with `retry_after_s`, `account_inactive`); a 502 or a lost answer
 * means the app should read getDataExport() before it asks again.
 */
export function requestDataExport(
  client: ExportFunctionClient,
  signal: AbortSignal,
): Promise<RpcResult<ExportFile>> {
  return invokeExport(client, 'export-my-data', 'POST', signal);
}

/** A new link for a ready export (`not_found` for another member's, `invalid_state` once it is not ready). */
export function signDataExport(
  client: ExportFunctionClient,
  exportId: string,
  signal: AbortSignal,
): Promise<RpcResult<ExportFile>> {
  return invokeExport(
    client,
    `export-my-data?export_id=${encodeURIComponent(exportId)}`,
    'GET',
    signal,
    exportId,
  );
}
