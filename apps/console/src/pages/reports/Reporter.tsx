// Who filed a report: the member's chip, or "Automatic" when the system filed it itself (08 §9.4), so it never
// reads as a deleted member.
import type { ReportRow } from '@cousj/schemas';
import { useTranslation } from 'react-i18next';
import { UserChip } from '../../components/UserChip';

export function Reporter({ report }: { report: Pick<ReportRow, 'reporter' | 'automatic'> }) {
  const { t } = useTranslation();
  if (report.automatic) {
    return <span className="text-muted-foreground">{t('console.reports.automatic')}</span>;
  }
  return <UserChip member={report.reporter} />;
}
