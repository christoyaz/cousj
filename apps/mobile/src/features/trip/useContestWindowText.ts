// The contest window said as a short length, for the driver's absent sheet and Help's answer about a driver who did
// not come. Apart from the read (useContestWindow), so that a test can stand in for the read alone.
import { useTranslation } from 'react-i18next';

/** The window as a short length: whole hours as "24 h", anything else in minutes ("3 min"). */
export function useContestWindowText(minutes: number | null): string | null {
  const { t } = useTranslation();
  if (minutes === null) return null;
  return minutes % 60 === 0
    ? t('tripday.absent.window.hours', { count: minutes / 60 })
    : t('tripday.absent.window.minutes', { count: minutes });
}
