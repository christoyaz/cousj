// SettingsHistoryDrawer (design 06 §10, B45 part 2c): a right-hand sheet that lists the saved versions of one registry
// key, newest first as admin_settings_history sends them: the version, when it was saved (Beirut time), the old and new
// value and the reason. The server never sends who saved a version, so the sheet shows no name. A value the audit log
// withheld (it held an e-mail, a phone number or a coordinate) reads "Not kept in the log". The drawer reads only while
// a key is chosen; closing it drops nothing the page needs. Admin only: the server refuses anyone else, and the sheet
// then shows the console's sentence and no table. The page that opens it (Rules, App settings) is a separate change.
import { adminSettingsHistory, type JsonValue, type SettingVersion } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../api/client-context';
import { unwrap } from '../api/read-failure';
import { showValue } from '../pages/settings/draft';
import { DateTime } from './DateTime';
import { DetailSheet } from './DetailSheet';
import { ErrorMessage } from './ErrorMessage';

export interface SettingsHistoryDrawerProps {
  /** The key whose versions to show; null keeps the drawer closed and reads nothing. */
  settingKey: string | null;
  onClose: () => void;
}

// The audit log keeps the string "withheld" in place of a value it refuses to hold (08 §13.4), and a number with three
// or more decimals as text with a decimal comma (it looks like a coordinate to the log's filter): "1,255" is 1.255.
const WITHHELD = 'withheld';
const COMMA_NUMBER = /^-?\d{1,3},\d{3,}$/;

export function SettingsHistoryDrawer({ settingKey, onClose }: SettingsHistoryDrawerProps) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const query = useQuery({
    queryKey: ['settings-history', settingKey],
    enabled: settingKey !== null,
    queryFn: async ({ signal }) => {
      if (settingKey === null) return [];
      return unwrap(await adminSettingsHistory(client, settingKey, signal));
    },
  });

  const shown = (value: JsonValue): string => {
    if (value === WITHHELD) return t('console.settingsHistory.withheld');
    if (typeof value === 'string' && COMMA_NUMBER.test(value)) return value.replace(',', '.');
    return showValue(value);
  };

  let body;
  if (query.data === undefined && query.isError) {
    const code =
      'code' in query.error && typeof query.error.code === 'string' ? query.error.code : 'unknown';
    body = <ErrorMessage code={code} reference={reference} />;
  } else if (query.data === undefined) {
    body = <p role="status">{t('console.settingsHistory.loading')}</p>;
  } else if (query.data.length === 0) {
    body = <p>{t('console.settingsHistory.empty')}</p>;
  } else {
    body = <VersionTable versions={query.data} shown={shown} />;
  }

  return (
    <DetailSheet
      open={settingKey !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('console.settingsHistory.title', { key: settingKey ?? '' })}
    >
      {body}
    </DetailSheet>
  );
}

function VersionTable({
  versions,
  shown,
}: {
  versions: SettingVersion[];
  shown: (value: JsonValue) => string;
}) {
  const { t } = useTranslation();
  return (
    <table className="w-full border-collapse text-start">
      <caption className="sr-only">{t('console.settingsHistory.caption')}</caption>
      <thead>
        <tr className="border-b border-border">
          {(['version', 'saved', 'change', 'reason'] as const).map((column) => (
            <th key={column} scope="col" className="p-2 text-start">
              {t(`console.settingsHistory.col.${column}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {versions.map((entry) => (
          <tr key={entry.version} className="border-b border-border align-top">
            <th scope="row" className="p-2 text-start font-medium">
              {entry.version}
            </th>
            <td className="p-2">
              <DateTime at={entry.at} />
            </td>
            <td className="p-2 break-all">
              {t('console.settings.diff', { old: shown(entry.old), new: shown(entry.new) })}
            </td>
            <td className="p-2">{entry.reason ?? t('console.settingsHistory.noReason')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
