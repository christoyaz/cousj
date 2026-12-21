// M38 while it is open (05 M38; 04 §5.8), for both places that ask: the publish review (before the first Publish)
// and Start trip (after a withdrawal or a new text version). It reads the published live-location notice when it
// mounts and hands what the driver read to `onAccept`, so the grant names that text's version; a notice that could
// not be read, or a grant that failed, shows its sentence in the sheet with Try again (a retry of a failed grant
// sends the same version again). Nothing here records anything: the caller does.
import { useTranslation } from 'react-i18next';
import { errorText, type AppError } from '../../../lib/errors';
import { useLegalDocument } from '../../legal';
import { LiveConsentSheet, type LiveConsentText } from './LiveConsentSheet';

const CONSENT_REF = 'M38';

export interface LiveConsentHostProps {
  recording: boolean;
  /** The error of the last grant, when it failed. */
  grantError: AppError | undefined;
  onAccept: (version: string) => void;
  onNotNow: () => void;
}

export function LiveConsentHost({
  recording,
  grantError,
  onAccept,
  onNotNow,
}: LiveConsentHostProps) {
  const { t } = useTranslation();
  const { query, retry } = useLegalDocument('live_location_notice');
  let text: LiveConsentText;
  let onRetry = retry;
  if (query.status === 'loading') text = { status: 'loading' };
  else if (query.status === 'error') {
    const failure = errorText(query.error, CONSENT_REF);
    text = { status: 'error', message: t(failure.key, failure.params) };
  } else if (grantError !== undefined) {
    const failure = errorText(grantError, CONSENT_REF);
    text = { status: 'error', message: t(failure.key, failure.params) };
    const { version } = query.document;
    onRetry = () => onAccept(version);
  } else {
    text = { status: 'ready', version: query.document.version, bodyMd: query.document.bodyMd };
  }
  return (
    <LiveConsentSheet
      visible
      text={text}
      recording={recording}
      onAccept={onAccept}
      onNotNow={onNotNow}
      onRetry={onRetry}
    />
  );
}
