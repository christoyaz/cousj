// A typed read that failed, as TanStack Query's error (design 06 §8.4): the page reads `code` (the server's
// error code or the transport's) and shows the console's sentence for it; nothing the server sent is kept.
import type { RpcResult } from '@cousj/api-client';

export class ReadFailure extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'ReadFailure';
    this.code = code;
  }
}

/** Answers that say the caller may not read this: what that read returned before is dropped, and its refresh interval stops. */
export const REFUSED: ReadonlySet<string> = new Set([
  'forbidden',
  'mfa_required',
  'reauth_required',
]);

// Pages throw ReadFailure (its `code`) or their own failure with the code as the message.
export const isRefusal = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  return REFUSED.has(
    'code' in error && typeof error.code === 'string' ? error.code : error.message,
  );
};

/** The answer's value, or a ReadFailure with its error code. */
export function unwrap<T>(result: RpcResult<T>): T {
  if (result.error !== null) throw new ReadFailure(result.error.code);
  return result.data;
}
