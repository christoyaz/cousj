// M63, Block (05 M63; a11y-annotations M63: "title, line, Block (destructive), Cancel"; S11-Safety F7): "Block
// <full name>?", "You won't see each other's trips, requests or messages.", and, when there are shared
// upcoming trips, "Your shared upcoming trips will be cancelled with no penalty for either of you:" with
// each trip's Beirut day and time. Block is the destructive action and waits until the shared trips are
// known, so nobody confirms without seeing what it cancels; Cancel is the way out. The blocked member is
// never told, so nothing here speaks of telling them. Like ReportSheet, the sheet's content only, a pure
// component: the caller reads `get_block_effects`, runs `block_user` and says how each went.
import { tokens } from '@cousj/design-tokens';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, StatusStrip } from '../../../ui';
import type { BlockEffect, BlockEffectsStatus, BlockStatus } from '../types';
import { SheetTitle } from '../../../ui/SheetTitle';
import { useConnection } from '../../../lib/connection';
import { OfflineReason } from '../../connection';
import { useAnnounce } from '../../../ui/useAnnounce';

export interface BlockSheetProps {
  /** The member's full name. */
  personName: string;
  /** The shared upcoming trips blocking cancels; read when the sheet opens. */
  effects: readonly BlockEffect[];
  effectsStatus: BlockEffectsStatus;
  /** Reads the shared trips again; without it a failed read shows as plain text. */
  onRetryEffects?: () => void;
  /** The block: the caller runs `block_user` and sets `status`. */
  onConfirm: () => void;
  /** Cancel, and the scrim and back of the sheet host. */
  onClose: () => void;
  status?: BlockStatus;
}

export function BlockSheet({
  personName,
  effects,
  effectsStatus,
  onRetryEffects,
  onConfirm,
  onClose,
  status = 'idle',
}: BlockSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const blocking = status === 'blocking';
  const title = t('block.title', { name: personName });
  // The trips arrive after the sheet has opened and been read (07 §9.2).
  useAnnounce(effectsStatus === 'ready' && effects.length > 0 ? t('block.effects.intro') : null);

  return (
    <View
      testID="block-sheet"
      style={{
        paddingHorizontal: tokens.layout.gutter,
        paddingTop: theme.space['2'],
        paddingBottom: theme.space['3'],
        gap: theme.space['3'],
      }}
    >
      <SheetTitle title={title} />
      <AppText role="body" style={{ color: theme.colors.onSurface }}>
        {t('block.body')}
      </AppText>
      {effectsStatus === 'loading' ? (
        <AppText role="body" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('block.effects.loading')}
        </AppText>
      ) : effectsStatus === 'error' ? (
        onRetryEffects === undefined ? (
          <StatusStrip kind="error" text={t('block.effects.error')} testID="block-effects-status" />
        ) : (
          <StatusStrip
            kind="error"
            text={t('block.effects.error')}
            action="retry"
            onPress={onRetryEffects}
            testID="block-effects-status"
          />
        )
      ) : effects.length === 0 ? null : (
        <View style={{ gap: theme.space['2'] }}>
          <AppText
            role="body"
            accessibilityLiveRegion="polite"
            style={{ color: theme.colors.onSurface }}
          >
            {t('block.effects.intro')}
          </AppText>
          <View accessibilityRole="list" style={{ gap: theme.space['1'] }}>
            {effects.map((effect) => {
              const at = new Date(effect.departureAt);
              return (
                <View key={effect.tripId} role="listitem" accessible>
                  <AppText role="body" style={{ color: theme.colors.onSurface }}>
                    {t('block.effects.item', {
                      when: `${formatDate(at)} ${formatTime(at)}`,
                      label: effect.label,
                    })}
                  </AppText>
                </View>
              );
            })}
          </View>
        </View>
      )}
      {status === 'error' ? (
        <StatusStrip
          kind="error"
          text={t('block.error', { name: personName })}
          testID="block-status"
        />
      ) : null}
      <View style={{ gap: theme.space['3'], marginTop: theme.space['2'] }}>
        <AppButton
          size="lg"
          variant="destructive"
          label={t('block.confirm')}
          loading={blocking}
          disabled={effectsStatus !== 'ready' || offline}
          onPress={onConfirm}
          testID="block-sheet-confirm"
        />
        <OfflineReason />
        <AppButton
          size="lg"
          variant="tertiary"
          label={t('common.cancel')}
          disabled={blocking}
          onPress={onClose}
          testID="block-sheet-cancel"
        />
      </View>
    </View>
  );
}
