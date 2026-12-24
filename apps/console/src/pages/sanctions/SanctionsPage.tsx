// C06 Sanctions (design 06 §9.3, DS-08), read side: find a member (or arrive from a report with ?user= and ?report=),
// see the account, choose a step (warning, 7 or 30 days of suspension) and read what it would do
// (admin_preview_sanction, nothing written). Applying a step and lifting it are the next part's, and the ban a later
// one. The reports named in the address (at most 20) are only counted here. The router's guard and the server's
// `require_staff` decide who may open it, and the server checks every rule again (R-3, R-15). Everything shown is a
// name, a count or an account state: no e-mail, role or coordinate is read.
import { useSearchParams } from 'react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberPanel } from './MemberPanel';
import { MemberSearch } from './MemberSearch';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_REPORTS = 20;

/** The well-formed, distinct report ids of the address, at most the server's 20. */
export function reportIdsOf(params: URLSearchParams): string[] {
  const ids = params.getAll('report').filter((id) => UUID.test(id));
  return [...new Set(ids.map((id) => id.toLowerCase()))].slice(0, MAX_REPORTS);
}

export function SanctionsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const user = params.get('user');
  const userId = user !== null && UUID.test(user) ? user.toLowerCase() : null;
  const reportIds = reportIdsOf(params);
  const choose = (id: string | null) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (id === null) {
        // The reports belong to the member that was open: another member starts with none.
        next.delete('user');
        next.delete('report');
      } else next.set('user', id);
      return next;
    });
  // The member on screen, or nothing once the page is left: an answer can land after the staff member moved on.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    shown.current = userId;
    return () => {
      shown.current = null;
    };
  }, [userId]);
  // A step that closed the reports must not name them again: the next step starts with none. Only while its member
  // is still on screen: setParams from a page that was left would bring the console back to it.
  const clearReports = (stepped: string) => {
    if (shown.current !== stepped) return;
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('report');
      return next;
    });
  };

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">{t('console.sanctions.title')}</h1>
      {userId === null ? (
        <MemberSearch onChoose={choose} />
      ) : (
        <MemberPanel
          key={userId}
          userId={userId}
          reportIds={reportIds}
          onChange={() => choose(null)}
          onApplied={() => clearReports(userId)}
        />
      )}
    </div>
  );
}
