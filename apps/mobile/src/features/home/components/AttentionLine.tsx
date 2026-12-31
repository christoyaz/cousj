// Home's attention line (05 M11, S0-87; B30): when something waits for the member, one info strip at the top of
// the Where to? card, without its bottom line, the bell icon, the kinds joined by " · " and a chevron, the whole
// strip one 48 dp button. One kind opens its page (requests and invites: Requests; changed trips: Trips; rides to rate:
// M48 for the first); several
// open a short list sheet, a row a kind. It reads the counts the Requests and Trips badges read. Nothing waits:
// nothing is drawn. Notes as built: a changed trip opens Trips' "Changed · review" row, not the trip itself
// (get_home sends counts, no trip id); rides to rate are counted from list_pending_ratings, not get_home; contests
// join with B38.
import { tokens } from '@cousj/design-tokens';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton, ListRow, ModalSheet, StatusStrip } from '../../../ui';
import { SheetTitle } from '../../../ui/SheetTitle';

export type AttentionKind = 'requests' | 'invites' | 'tripChanges' | 'ratings';

export interface AttentionLineProps {
  attention: { requestsToAnswer: number; invites: number; tripChanges: number };
  /** The rides still to rate (X4; M48), from list_pending_ratings. */
  toRate?: number;
  onOpen: (kind: AttentionKind) => void;
}

export function AttentionLine({ attention, toRate = 0, onOpen }: AttentionLineProps) {
  const { t } = useTranslation();
  const [listing, setListing] = useState(false);
  const kinds: { kind: AttentionKind; text: string }[] = [];
  if (attention.requestsToAnswer > 0) {
    kinds.push({
      kind: 'requests',
      text: t('home.attention.requests', { count: attention.requestsToAnswer }),
    });
  }
  if (attention.invites > 0) {
    kinds.push({
      kind: 'invites',
      text: t('home.attention.invites', { count: attention.invites }),
    });
  }
  if (attention.tripChanges > 0) {
    kinds.push({
      kind: 'tripChanges',
      text: t('home.attention.tripChanges', { count: attention.tripChanges }),
    });
  }
  if (toRate > 0) {
    kinds.push({ kind: 'ratings', text: t('home.attention.ratings', { count: toRate }) });
  }
  // The list goes with its second kind, and stays closed when one comes back.
  if (listing && kinds.length < 2) setListing(false);
  const [first] = kinds;
  if (first === undefined) return null;
  const open = (kind: AttentionKind) => {
    setListing(false);
    onOpen(kind);
  };
  return (
    <View>
      <StatusStrip
        kind="info"
        icon="attention"
        line={false}
        text={kinds.map((k) => k.text).join(' · ')}
        onPress={() => (kinds.length === 1 ? onOpen(first.kind) : setListing(true))}
        testID="home.attention"
      />
      {kinds.length === 1 ? null : (
        <ModalSheet
          visible={listing}
          onDismiss={() => setListing(false)}
          testID="home.attention.sheet"
        >
          <View style={{ paddingHorizontal: tokens.layout.gutter }}>
            <SheetTitle title={t('home.attention.title')} />
          </View>
          {kinds.map((k) => (
            <ListRow
              key={k.kind}
              title={k.text}
              onPress={() => open(k.kind)}
              testID={`home.attention.${k.kind}`}
            />
          ))}
          {/* For a member who cannot swipe it down or tap the scrim (WCAG 2.5.7). */}
          <View style={{ paddingHorizontal: tokens.layout.gutter }}>
            <AppButton
              size="lg"
              variant="tertiary"
              label={t('common.close')}
              onPress={() => setListing(false)}
              testID="home.attention.close"
            />
          </View>
        </ModalSheet>
      )}
    </View>
  );
}
