// The block of a member, from M63's sheet (05 M63; 03 §4.9 `block_user`; B39): one `block_user` under one key per
// confirmation, kept after a failure so a retry of a block that did reach the server returns it (useWrite,
// 03 §4.5), and a new key once it went through. A tap while a block runs sends nothing (null). A refusal or a
// thrown call shows only as `error`; nothing the server said is shown, and the member's id is never logged.
import { blockUser } from '@cousj/api-client';
import { useCallback, useState } from 'react';
import type { AppError } from '../../lib/errors';
// From its own file for the same reason as useWrite below.
import { forgetFind } from '../find/session';
import { getSupabase } from '../../lib/supabase';
// The write hook and the error shape of the request writes. Read from their own file, not the trip feature's index:
// the index reaches the chat, which reaches this feature, and a cycle of barrels loads half-built modules.
import { appError, useWrite } from '../trip/request-mutations';
import type { BlockStatus } from './types';

const UNKNOWN: AppError = { code: 'unknown', params: {} };

type Answer = { ok: true } | { ok: false; error: AppError };

/** How a block ended: the member is blocked, or nothing was blocked. */
export type BlockOutcome = 'blocked' | 'failed';

export function useBlockMember(): {
  status: BlockStatus;
  block: (userId: string) => Promise<BlockOutcome | null>;
  /** Clears a failure, when the sheet is opened again. */
  reset: () => void;
} {
  const writing = useWrite();
  const [failed, setFailed] = useState(false);
  const { run } = writing;
  const block = useCallback(
    async (userId: string): Promise<BlockOutcome | null> => {
      setFailed(false);
      const answer = await run(
        userId,
        async (clientRequestId, signal): Promise<Answer> => {
          try {
            const result = await blockUser(getSupabase(), { userId, clientRequestId }, signal);
            return result.error === null
              ? { ok: true }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (done) => done.ok,
      );
      // Null: a tap during a block (turned away by useWrite) or the screen has gone.
      if (answer === null) return null;
      if (!answer.ok) {
        setFailed(true);
        return 'failed';
      }
      // 05 P8: the client hides cached rows too; a search row names no driver id, so all of them go.
      forgetFind();
      return 'blocked';
    },
    [run],
  );
  const reset = useCallback(() => setFailed(false), []);
  const status: BlockStatus = writing.submitting ? 'blocking' : failed ? 'error' : 'idle';
  return { status, block, reset };
}
