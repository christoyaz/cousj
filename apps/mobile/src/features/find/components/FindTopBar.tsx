// M22's small top bar (05 M22, S0-90: "the small top bar 'Where to?' with back"): Back and the title, below the
// status bar. On Android, Material's small bar: the back arrow at the start, the navy title after it; on the
// iPhone, a round back button and the title centred in the label colour (07 §5.12, S0-62), as PublishTopBar
// draws them. 07's `AppTopBar` is not built yet.

import { useTranslation } from 'react-i18next';

import { SmallTopBar } from '../../../ui';

export function FindTopBar({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  return (
    <SmallTopBar
      title={t('find.title')}
      titleIsHeader
      centredOnIos
      onBack={onBack}
      backLabel={t('common.back.a11y')}
      backTestID="find-back"
    />
  );
}
