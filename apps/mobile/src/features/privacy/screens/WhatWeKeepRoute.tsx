// The route of M58's list (`(account)/privacy/what-we-keep`; B43): reads get_privacy_summary (queries.ts) and
// gives the pure WhatWeKeepScreen its state.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { usePrivacySummary } from '../queries';
import { usePrivacyBack } from './PrivacyCentreRoute';
import { WhatWeKeepScreen, type WhatWeKeepState } from './WhatWeKeepScreen';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M58';

export function WhatWeKeepRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const onBack = usePrivacyBack();
  const { query, reload } = usePrivacySummary();

  let state: WhatWeKeepState;
  if (query.status === 'ready') state = { status: 'ready', summary: query.summary };
  else if (query.status === 'loading') state = { status: 'loading' };
  else {
    const { key, params } = errorText(query.error, REF);
    state = { status: 'error', text: t(key, params) };
  }

  return (
    <WhatWeKeepScreen
      state={state}
      onBack={onBack}
      onRetry={reload}
      onHelp={() => router.push('/help')}
    />
  );
}
