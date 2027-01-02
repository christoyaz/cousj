// The top bar of the privacy pages (05 §3.2: cards): the back control, named "Back" (07 §5.12), and the
// page's title as its header, navy on Android and the label colour on the iPhone (07 §5.12, S0-62), as M66's.

import { useTranslation } from 'react-i18next';

import { SmallTopBar } from '../../../ui';

export interface PrivacyBarProps {
  title: string;
  onBack: () => void;
  testID: string;
}

export function PrivacyBar({ title, onBack, testID }: PrivacyBarProps) {
  const { t } = useTranslation();
  return (
    <SmallTopBar
      testID={testID}
      title={title}
      onBack={onBack}
      backLabel={t('common.back.a11y')}
      backTestID={`${testID}-back`}
    />
  );
}
