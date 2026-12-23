// The request id of an Edge Function's answer (design 08 §14.4, ASVS 16.5.1, PT-ERR-01): every answer carries it in
// the `x-request-id` header, an error answer also in its JSON body as `request_id`, and a fault nothing caught
// is a generic 500 that holds the id and nothing of the fault. The id is the proxy's when it sent a UUID in
// `x-request-id` (so one id follows a call through every log), else a new one. The function's log line for a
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

/** The answer with its id: the header always, the body's `request_id` for an error that sent a JSON object. */
async function stamped(response: Response, id: string): Promise<Response> {
  const headers = new Headers(response.headers);
  headers.set('x-request-id', id);
  let body: BodyInit | null = response.body;
  if (
    response.status >= 400 &&
    (response.headers.get('content-type') ?? '').toLowerCase().includes('json')
  ) {
    const text = await response.text();
    body = text;
    if (text.length <= MAX_ERROR_BODY) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          body = JSON.stringify({ ...parsed, request_id: id });
          headers.delete('content-length');
        }
      } catch {
        // Not JSON after all: the text goes out as it came.
      }
    }
  }
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * The handler with a request id on every answer. A fault the handler did not catch is answered
 * `{code: 'PT500', message: 'internal', request_id}`; the log gets the id, the function and the status (and
 * `error: 'internal'` for that fault), never the fault's text.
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
      response = await handler(request);
    } catch {
      fault = true;
      response = Response.json({ code: 'PT500', message: 'internal' }, { status: 500 });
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
    return stamped(response, id);
  };
}
