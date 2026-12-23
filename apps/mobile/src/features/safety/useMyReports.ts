// M62b's read (05 M62b; 03 `list_my_reports`; B39): the caller's own reports, read when the page opens under 05 §4.4's
// 10 s (a call that hears nothing for 10 s is an error), as rows of category, status and the date sent: never the
// target, the note or the outcome (08: the reporter is not told the sanction). A refusal or a thrown call is an
// error; retry() reads again, the error showing as `retrying` until the new answer comes (07 ErrorState). A read
// left behind (the page left, another try) is aborted and its answer dropped.
import { listMyReports } from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import type { MyReportsState } from './screens/MyReportsScreen';
import type { MyReportRow } from './types';

const READ_TIMEOUT_MS = 10_000;

export function useMyReports(): { state: MyReportsState; retry: () => void } {
  const [state, setState] = useState<MyReportsState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const read = new AbortController();
    const timer = setTimeout(() => read.abort(), READ_TIMEOUT_MS);
    let live = true;
    void listMyReports(getSupabase(), read.signal)
      .then((result): MyReportsState =>
        result.error === null
          ? {
              status: 'ready',
              reports: result.data.map((report): MyReportRow => ({
                id: report.id,
                category: report.category,
                status: report.status,
                createdAt: report.createdAt,
              })),
            }
          : { status: 'error' },
      )
      .catch((): MyReportsState => ({ status: 'error' }))
      .then((next) => {
        if (live) setState(next);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      read.abort();
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setState((last) => (last.status === 'error' ? { status: 'error', retrying: true } : last));
    setAttempt((count) => count + 1);
  }, []);
  return { state, retry };
}
