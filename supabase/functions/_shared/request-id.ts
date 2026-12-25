// The request id of an Edge Function's answer (design 08 §15.6, ASVS 16.5.1, PT-ERR-01): every answer carries it in
// the `x-request-id` header, an error answer also in its JSON body as `request_id`, and a fault nothing caught
// is a generic 500 that holds the id and nothing of the fault. The id is the one the request came with in
// `x-request-id` when it is a UUID (the proxy's, once it sets one, so one id follows a call through every log; a caller
// can send one too and nothing is decided on it), else a new one. The function's log line for a
// failure holds the id, the function's name and the status, never a body, a token, an e-mail or a coordinate.
// B50.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The id the proxy gave in `x-request-id` when it is a UUID, else a new one. */
export function requestIdOf(headers: Headers): string {
  const given = headers.get('x-request-id')?.toLowerCase();
  return given !== undefined && UUID.test(given) ? given : crypto.randomUUID();
}

export interface RequestIdOptions {
  log?: (line: string) => void;
}

type Handler = (request: Request) => Promise<Response> | Response;

/** An error body is a small JSON object; a larger one is left alone. */
const MAX_ERROR_BODY = 16 * 1024;

const GENERIC = { code: 'PT500', message: 'internal' };

/**
 * The answer with its id: the header always, the body's `request_id` for an error that sent a small JSON object
 * (and, for a server error whose body names no `code`, `message` or `error`, the code `internal`).
 * A body that is read is sent on as the bytes it was, so a body that is not text survives.
 */
async function stamped(response: Response, id: string): Promise<Response> {
  const headers = new Headers(response.headers);
  headers.set('x-request-id', id);
  let body: BodyInit | null = response.body;
  if (
    response.status >= 400 &&
    (response.headers.get('content-type') ?? '').toLowerCase().includes('json')
  ) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    body = bytes;
    headers.delete('content-length');
    if (bytes.length <= MAX_ERROR_BODY) {
      try {
        const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          // A server error that names nothing (an empty `{}`) would be left without a code once the id is in: it
          // gets `internal`, the code the functions already use for it.
          const named = ['code', 'message', 'error'].some(
            (key) => typeof (parsed as Record<string, unknown>)[key] === 'string',
          );
          body = JSON.stringify({
            ...(response.status >= 500 && !named ? { code: 'internal' } : {}),
            ...parsed,
            request_id: id,
          });
        }
      } catch {
        // Not JSON or not text after all: the bytes go out as they came.
      }
    }
  }
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

/** The generic 500 of a fault: the id and nothing of the fault. */
function generic(id: string): Response {
  return Response.json(
    { ...GENERIC, request_id: id },
    { status: 500, headers: { 'x-request-id': id } },
  );
}

/**
 * The handler with a request id on every answer. A fault the handler did not catch, or an answer that cannot be
 * stamped (a body already read, a failing stream), is answered `{code: 'PT500', message: 'internal', request_id}`;
 * the log gets the id, the function and the status (and `error: 'internal'` for a fault), never the fault's text.
 */
export function withRequestId(
  fn: string,
  handler: Handler,
  options: RequestIdOptions = {},
): (request: Request) => Promise<Response> {
  const log = options.log ?? ((line: string) => console.log(line));
  return async (request) => {
    const id = requestIdOf(request.headers);
    let response: Response;
    let fault = false;
    try {
      response = await stamped(await handler(request), id);
    } catch {
      fault = true;
      response = generic(id);
    }
    if (response.status >= 400) {
      log(
        JSON.stringify({
          fn,
          request_id: id,
          status: response.status,
          ...(fault ? { error: 'internal' } : {}),
        }),
      );
    }
    return response;
  };
}
