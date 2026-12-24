// One call under 05 §4.4's 10 s: aborted and `timeout` at the limit even when the client never settles,
// `unknown` when it throws. An abort from the caller (a screen left) ends the wait at once, so no timer outlives
// the screen; the caller drops that answer.
import type { RpcResult } from '@cousj/api-client';

export const CALL_TIMEOUT_MS = 10_000;

export async function withinLimit<T>(
  call: (signal: AbortSignal) => Promise<RpcResult<T>>,
  controller: AbortController,
): Promise<RpcResult<T>> {
  const failed = (code: 'timeout' | 'unknown'): RpcResult<T> => ({
    data: null,
    error: { code, params: {}, hint: null } as RpcResult<T>['error'] & object,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<RpcResult<T>>((resolve) => {
    const end = () => resolve(failed('timeout'));
    controller.signal.addEventListener('abort', end, { once: true });
    timer = setTimeout(() => {
      controller.abort();
      end();
    }, CALL_TIMEOUT_MS);
  });
  const answer = (async () => {
    try {
      return await call(controller.signal);
    } catch {
      return failed('unknown');
    }
  })();
  try {
    return await Promise.race([answer, limit]);
  } finally {
    clearTimeout(timer);
  }
}
