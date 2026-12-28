// B94 (review-log X7-5; 05 M17; board M17-place-search): the floating search bar over the pin map, with its results
// in a card under it. It asks search_places once the member stops typing; a picked result moves the map (the member
// still places the pin). A town or village reads "Area, <district>"; a spot reads its area. No address, no
// coordinate, and what was typed is kept nowhere. The route draws it only while features.place_search is on.
import type { PlaceHit, RpcResult } from '@cousj/api-client';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Platform, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { errorText } from '../../../lib/errors';
import type { LatLng } from '../../../map';
import { withinLimit } from '../../../lib/within-limit';
import { useAppTheme } from '../../../theme/theme';
import { AppIcon } from '../../../ui/AppIcon';
import { AppIconButton } from '../../../ui/AppIconButton';
import { AppText, textStyle } from '../../../ui/AppText';
import { FloatingSurface } from '../../../ui/FloatingSurface';
import { useAnnounce } from '../../../ui/useAnnounce';
import { ListRow } from '../../../ui/ListRow';

export type PlaceSearcher = (
  query: string,
  signal: AbortSignal,
) => Promise<RpcResult<readonly PlaceHit[]>>;

/** How long the member must stop typing before the server is asked (60 searches a minute at most). */
export const SEARCH_PAUSE_MS = 400;
/** search_places' own limits. */
const MIN_LETTERS = 2;
const MAX_LETTERS = 60;
/** The bar's height (the board), and the share of the window the results may take above the keyboard. */
const BAR_HEIGHT = 56;
const CARD_SHARE = 0.4;

type Answer = { query: string; result: RpcResult<readonly PlaceHit[]> };

export function PlaceSearch({
  search,
  onPick,
  onActiveChange,
}: {
  search: PlaceSearcher;
  onPick: (point: LatLng) => void;
  /** True while the field is in use: the screen gives the bar the back button's room. */
  onActiveChange?: (active: boolean) => void;
}) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const { height } = useWindowDimensions();
  const input = useRef<TextInput>(null);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [attempt, setAttempt] = useState(0);
  const query = text.trim();
  const long = [...query].length >= MIN_LETTERS;
  const active = focused || text !== '';

  useEffect(() => {
    onActiveChange?.(active);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  // The keyboard closed by the system (Android back) leaves the field focused: it is let go.
  useEffect(() => {
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      input.current?.blur();
      setFocused(false);
    });
    return () => hidden.remove();
  }, []);

  useEffect(() => {
    if (!long) return;
    const controller = new AbortController();
    let live = true;
    const timer = setTimeout(() => {
      void withinLimit((signal) => search(query, signal), controller).then((result) => {
        if (live) setAnswer({ query, result });
      });
    }, SEARCH_PAUSE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, long, search, attempt]);

  const retry = () => {
    if (answer === null || answer.result.error === null) return;
    setAnswer(null);
    setAttempt((count) => count + 1);
  };

  const close = () => {
    setText('');
    setAnswer(null);
    setFocused(false);
    input.current?.blur();
    Keyboard.dismiss();
  };

  // Places found for earlier words stay while the new ones are asked for; "nothing" and an error never do.
  const hits = long && answer !== null ? (answer.result.data ?? []) : [];
  const current = long && answer?.query === query ? answer.result : null;
  let message: string | null = null;
  if (long && hits.length === 0) {
    if (current === null) message = t('pin.search.searching');
    else if (current.error === null) message = t('pin.search.none');
  }
  if (current !== null && current.error !== null) {
    const { key, params } = errorText(current.error, 'M17');
    message = t(key, params);
  }

  // Android reads the live card; VoiceOver is told the same: how many were found, or why none are shown.
  useAnnounce(current === null ? null : (message ?? t('pin.search.found', { count: hits.length })));

  return (
    <View style={{ gap: theme.space['2'] }}>
      <FloatingSurface pill>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: BAR_HEIGHT,
            paddingStart: theme.space['4'],
            paddingEnd: theme.space['1'],
            gap: theme.space['3'],
          }}
        >
          <AppIcon name="action.find" size="md" color="onSurface" />
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={t('pin.search.label')}
            placeholderTextColor={theme.colors.onSurfaceVariant}
            accessibilityLabel={t('pin.search.label')}
            maxLength={MAX_LETTERS}
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={retry}
            style={[
              textStyle('body', Platform.OS === 'ios' ? 'ios' : 'android'),
              { flex: 1, minHeight: theme.size.touchMin, color: theme.colors.onSurface },
            ]}
          />
          {active ? (
            <AppIconButton
              icon="clearText"
              accessibilityLabel={t('pin.search.clear')}
              onPress={close}
              color="onSurface"
            />
          ) : null}
        </View>
      </FloatingSurface>
      {long ? (
        <FloatingSurface live>
          {message === null ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: height * CARD_SHARE }}
            >
              {hits.map((hit) => (
                <ListRow
                  key={hit.id}
                  accessibilityHint={t('pin.spot.hint')}
                  title={hit.name}
                  supporting={
                    // Outside the nine districts of the design, a town's area is the district's own name.
                    hit.area
                      ? t('pin.search.area', {
                          district: hit.district === 'Other' ? hit.locality : hit.district,
                        })
                      : hit.locality
                  }
                  leading={
                    <AppIcon name={hit.area ? 'areaPlace' : 'pickup'} size="md" color="onSurface" />
                  }
                  onPress={() => {
                    close();
                    onPick(hit.point);
                  }}
                  testID={`pin-hit-${hit.id}`}
                />
              ))}
              {/* The town names' licence (ODbL; NOTICE): the list can cover the map and its credit. */}
              <AppText
                role="caption"
                style={{
                  color: theme.colors.onSurfaceVariant,
                  paddingHorizontal: theme.space['4'],
                  paddingVertical: theme.space['2'],
                }}
              >
                {t('pin.search.credit')}
              </AppText>
            </ScrollView>
          ) : (
            <View style={{ padding: theme.space['4'] }}>
              <AppText role="secondary">{message}</AppText>
            </View>
          )}
        </FloatingSurface>
      ) : null}
    </View>
  );
}
