// A To answer card (05 M13, S0-107, S0-109; the S8-Requests board): one white card that is one button and
// opens the request (M29), with no inline Accept or Decline. The initials, the full name with the check
// when earned, what is asked and the day, then what the stop adds (a request on my trip) or the pickup (an
// invite to me), and, when the stop breaks the promise, the red line with the clock (no strip, no pill).
// The effect, the pickup range and the promise are to-campus lines (copy notes; 03: breaks_promise is
// to_campus only): from a campus an invite says when the trip leaves the campus (`trip.leavesCampus`), and a
// request shows no effect line, whose from-campus sentence waits for the student (decisions log, B33). The
// button's name holds every visible text, an estimate read "about" and the range "between" (05 §4.3), the day
// read in full and "minutes" in words (a11y annotations, M13); its hint says where it goes (issue #212).
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppIcon, AppText, Card } from '../../../ui';
import { formatDate, formatSpokenDate, formatTime } from '../../../lib/time';
import type { ToAnswerItem } from '../types';
import { ReliabilityCounts, useReliabilityWords } from '../../../ui/ReliabilityCounts';
import { MemberRow } from './parts';

interface Lines {
  asked: string;
  askedSpoken: string;
  effect?: string;
  effectSpoken?: string;
  late?: string;
  lateSpoken?: string;
}

function useLines(item: ToAnswerItem): Lines {
  const { t } = useTranslation();
  const { trip } = item;
  const departure = new Date(trip.departureAt);
  const ask = { date: formatDate(departure), campusCode: trip.campusCode };
  const askSpoken = { date: formatSpokenDate(departure), campusCode: trip.campusCode };
  if (trip.direction === 'from_campus') {
    if (item.kind === 'request') {
      return {
        asked: t('requests.row.asksForSeat.from', ask),
        askedSpoken: t('requests.row.asksForSeat.from.a11y', askSpoken),
      };
    }
    const time = formatTime(departure);
    return {
      asked: t('requests.row.invitesYou.from', ask),
      askedSpoken: t('requests.row.invitesYou.from.a11y', askSpoken),
      effect: t('trip.leavesCampus', { campusCode: trip.campusCode, time }),
      effectSpoken: t('trip.leavesCampus.a11y', { campus: trip.campus, time }),
    };
  }
  if (item.kind === 'invite') {
    const asked = {
      asked: t('requests.row.invitesYou.to', ask),
      askedSpoken: t('requests.row.invitesYou.to.a11y', askSpoken),
    };
    // The list's rows have no pickup: it comes with the invite quote on M29.
    if (
      item.pickupFrom === undefined ||
      item.pickupTo === undefined ||
      item.arrivesBy === undefined
    ) {
      return asked;
    }
    const values = {
      from: formatTime(new Date(item.pickupFrom)),
      to: formatTime(new Date(item.pickupTo)),
      time: formatTime(new Date(item.arrivesBy)),
    };
    return {
      ...asked,
      effect: t('invite.pickupLine', values),
      effectSpoken: t('invite.pickupLine.a11y', values),
    };
  }
  const { extraMinutes, campusEtaAt } = item;
  // The list's rows have no effect: use-row-effects.ts asks each one's insert quote.
  if (extraMinutes === undefined || campusEtaAt === undefined) {
    return {
      asked: t('requests.row.asksForSeat.to', ask),
      askedSpoken: t('requests.row.asksForSeat.to.a11y', askSpoken),
    };
  }
  const values = {
    minutes: extraMinutes,
    campusCode: trip.campusCode,
    time: formatTime(new Date(campusEtaAt)),
  };
  // Drawn "at CST about 07:58" only on the card that breaks the promise (the S8-Requests board); read
  // "about" on every card, since the arrival is one estimate (05 §4.3 Estimates).
  const estimate = t('requests.row.effectEstimate', values);
  const { lateRisk } = item;
  const promise = lateRisk === undefined ? undefined : formatTime(new Date(lateRisk.promiseAt));
  return {
    asked: t('requests.row.asksForSeat.to', ask),
    askedSpoken: t('requests.row.asksForSeat.to.a11y', askSpoken),
    effect: lateRisk === undefined ? t('requests.row.effect', values) : estimate,
    effectSpoken: t('requests.row.effectEstimate.a11y', { ...values, count: extraMinutes }),
    late:
      lateRisk === undefined
        ? undefined
        : t('promise.lateBy', { minutes: lateRisk.minutes, time: promise }),
    lateSpoken:
      lateRisk === undefined
        ? undefined
        : t('promise.lateBy.a11y', { count: lateRisk.minutes, time: promise }),
  };
}

export function ToAnswerCard({ item, onOpen }: { item: ToAnswerItem; onOpen: () => void }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { otherMember } = item;
  const { asked, askedSpoken, effect, effectSpoken, late, lateSpoken } = useLines(item);
  const counts = useReliabilityWords(otherMember.reliability);
  const name = [
    otherMember.name,
    otherMember.verified ? t('common.verified') : undefined,
    askedSpoken,
    effectSpoken,
    lateSpoken,
    ...counts,
  ]
    .filter((part) => part !== undefined)
    .join(', ');

  return (
    <Card
      accessibilityLabel={name}
      accessibilityHint={t('requests.row.hint')}
      onPress={onOpen}
      testID={`to-answer-${item.id}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
        <MemberRow member={otherMember} style={{ flex: 1 }}>
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {asked}
          </AppText>
          {effect === undefined ? null : (
            // Times use tabular figures (07 §3.3).
            <AppText
              role="secondary"
              style={{ color: theme.colors.onSurface, fontVariant: ['tabular-nums'] }}
            >
              {effect}
            </AppText>
          )}
          {late === undefined ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
              <AppIcon
                name="promise.risk"
                size="sm"
                color="error"
                testID={`to-answer-${item.id}-late-icon`}
              />
              <AppText role="secondary" style={{ color: theme.colors.error, flexShrink: 1 }}>
                {late}
              </AppText>
            </View>
          )}
          <ReliabilityCounts reliability={otherMember.reliability} />
        </MemberRow>
        <AppIcon name="chevron.next" testID={`to-answer-${item.id}-chevron`} />
      </View>
    </Card>
  );
}
