// M29, a request or an invite to answer (05 M29 as amended by S0-108, S0-109; the S8-Accept board; 03 §4.5):
// the initials, the full name with the check when earned and what is asked ("asks for a seat" / "invites
// you"; the header reads one sentence), the day and the campus; then, for a request on my trip, the
// requester's stop and what it changes, and when it breaks the promise a red line with the clock (no strip); for an invite
// to me, the pickup range; the note as a quote. The bar holds Decline (outlined) beside Accept (filled, a
// little wider); declining asks no reason; a late risk asks "Accept anyway?" in a ConfirmSheet first, and
// only that sends the late risk acknowledged. While the sheet is open the screen behind is hidden from the
// reader (a11y-annotations P9). A pure screen fed by typed props; the map band comes from the caller (S0-108); the
// back button, the X3 price and the closed states come later (decisions log, B33). A request on my trip whose insert quote is not in yet
// (B33, RequestAnswer) shows the stop, then "Working out your detour" or the quote's error with Try again, in
// place of the effect lines, and Accept waits for the quote; after S-STALE a line says the trip changed.
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tokens } from '@cousj/design-tokens';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ReliabilityCounts } from '../../../ui/ReliabilityCounts';
import { Pressable, ScrollView, View } from 'react-native';
import { useAppTheme } from '../../../theme/theme';
import { errorText, type AppError } from '../../../lib/errors';
import {
  ActionBar,
  AppButton,
  AppIcon,
  AppProgress,
  AppText,
  Avatar,
  ConfirmSheet,
} from '../../../ui';
import { useAnnounce } from '../../../ui/useAnnounce';
import { formatDate, formatTime, formatWeekday } from '../../../lib/time';
import { withAlpha } from '../../../ui/colour';
import { RIPPLE } from '../../../ui/state';
import { MemberName } from '../components/parts';
import type { InviteToQuote, RequestDetail, RequestToQuote } from '../types';
import { useConnection } from '../../../lib/connection';
import { FloatingBack } from '../../trip/components/FloatingBack';
import { OfflineNotice, OfflineNoticeAtTop, OfflineReason } from '../../connection';

/** A request on my trip before its insert quote is in, or after it was refused. */
export type QuotePending = { status: 'loading' } | { status: 'error'; error: AppError };
export type AwaitingQuote = (RequestToQuote | InviteToQuote) & { pending: QuotePending };

/** The references `errors.unknown` shows for a refused insert quote and a refused accept. */
const QUOTE_REF = 'M29-quote';
const ACCEPT_REF = 'M29-accept';

export interface RequestDetailScreenProps {
  detail: RequestDetail | AwaitingQuote;
  /** The map band above the answer (05 M29, S0-108): the current route, the new one dashed, the request point. */
  map?: ReactNode;
  /** Leaves the page: the round Back over the map (M29). */
  onBack?: () => void;
  /** An invite's cost share, under what it offers (05 M29). */
  cost?: ReactNode;
  /** Asks for the insert quote again, after its error. */
  onRetryQuote?: () => void;
  /** The trip changed while the driver looked (S-STALE): the numbers shown are new. */
  stale?: boolean;
  /** Why the last Accept was refused, shown until the next one. */
  acceptError?: AppError;
  /** The answer being sent: its button is busy and the other disabled. */
  busy?: 'accept' | 'decline';
  /** `ackLateRisk` is true only after "Accept anyway" (03 §4.5 `p_ack_late_risk`). */
  onAccept: (ackLateRisk: boolean) => void;
  onDecline: () => void;
  /** The name and what it asks are one tap that opens the other member's person card (M35; DS-04, DS-10). */
  onOpenPerson?: () => void;
}

const HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

function Line(props: {
  icon: AppIconName;
  text: string;
  label?: string;
  late?: boolean;
  /** A refusal: read out when it appears (review round 1). */
  alert?: boolean;
  testID?: string;
}) {
  const theme = useAppTheme();
  const ink = props.late === true ? theme.colors.error : theme.colors.onSurface;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
      <AppIcon
        name={props.icon}
        size="sm"
        color={props.late === true ? 'error' : 'onSurfaceVariant'}
        testID={props.testID}
      />
      {/* Times use tabular figures (07 §3.3). */}
      <AppText
        role="secondary"
        accessibilityLabel={props.label}
        accessibilityRole={props.alert === true ? 'alert' : undefined}
        style={{ color: ink, flexShrink: 1, fontVariant: ['tabular-nums'] }}
      >
        {props.text}
      </AppText>
    </View>
  );
}

export function RequestDetailScreen({
  detail,
  map,
  onBack,
  cost,
  onRetryQuote,
  stale = false,
  acceptError,
  busy,
  onAccept,
  onDecline,
  onOpenPerson,
}: RequestDetailScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const [confirming, setConfirming] = useState(false);
  // The sheet closes when the accept it sent has its answer (busy goes from 'accept' to nothing).
  const [sent, setSent] = useState(busy);
  if (sent !== busy) {
    setSent(busy);
    if (sent === 'accept' && busy === undefined) setConfirming(false);
  }

  const { otherMember, trip } = detail;
  const toCampus = trip.direction === 'to_campus';
  const day = { date: formatDate(new Date(trip.departureAt)), campusCode: trip.campusCode };
  // One t() per key, so the i18n check sees each key used.
  const asked =
    detail.kind === 'request' ? t('request.detail.asksForSeat') : t('request.detail.invitesYou');
  // The header is one whole sentence per variant, the name interpolated (05 §13.2; a11y-annotations §0):
  // "Verified" is read right after the name when earned (07 §9.2). The `_verified` keys are i18next's
  // context form, each called by its full name so the i18n check sees it used.
  const name = { name: otherMember.name };
  const heading =
    detail.kind === 'request'
      ? otherMember.verified
        ? t('request.detail.title_verified', name)
        : t('request.detail.title', name)
      : otherMember.verified
        ? t('request.detail.title.invite.a11y_verified', name)
        : t('request.detail.title.invite.a11y', name);
  const pending = 'pending' in detail ? detail.pending : undefined;
  const lateMinutes =
    detail.kind === 'request' && !('pending' in detail) && toCampus
      ? detail.lateMinutes
      : undefined;

  const lines: { icon: AppIconName; text: string; label?: string; late?: boolean }[] = [];
  if (detail.kind === 'request') {
    lines.push({ icon: 'request.stop', text: detail.stopLabel });
    // Accepting a weekly request makes a standing seat, so the driver is told before answering.
    if (detail.weekly) {
      const weekday = formatWeekday(new Date(trip.departureAt), 'long');
      lines.push({ icon: 'repeat', text: t('request.detail.weekly', { weekday }) });
    }
    if (!('pending' in detail) && toCampus) {
      const values = {
        minutes: detail.extraMinutes,
        campusCode: trip.campusCode,
        time: formatTime(new Date(detail.campusEtaAt)),
        promise: formatTime(new Date(detail.promiseAt)),
      };
      // As drawn: the late frame writes the arrival as an estimate and no promise on this line.
      lines.push({
        icon: 'request.adds',
        text:
          lateMinutes === undefined
            ? t('request.detail.effect', values)
            : t('requests.row.effectEstimate', values),
      });
      if (lateMinutes !== undefined)
        lines.push({
          icon: 'promise.risk',
          late: true,
          text: t('request.detail.lateRisk', { minutes: lateMinutes, time: values.promise }),
        });
    }
  } else if (toCampus) {
    // The pickup range waits for the invite quote (the state below says so).
    if (!('pending' in detail)) {
      const values = {
        from: formatTime(new Date(detail.pickupFrom)),
        to: formatTime(new Date(detail.pickupTo)),
        time: formatTime(new Date(detail.arrivesBy)),
      };
      lines.push({
        icon: 'time',
        text: t('invite.pickupLine', values),
        label: t('invite.pickupLine.a11y', values),
      });
    }
  } else {
    const time = formatTime(new Date(trip.departureAt));
    lines.push({
      icon: 'time',
      text: t('trip.leavesCampus', { campusCode: trip.campusCode, time }),
      label: t('trip.leavesCampus.a11y', { campus: trip.campus, time }),
    });
  }

  // TalkBack reads the live regions below; iOS has none, so what appears is announced (05 §14 4.1.3).
  const words = (error: AppError | undefined, ref: string) => {
    if (error === undefined) return null;
    const { key, params } = errorText(error, ref);
    return t(key, params);
  };
  useAnnounce(stale ? t('request.detail.stale') : null);
  useAnnounce(words(pending?.status === 'error' ? pending.error : undefined, QUOTE_REF), {
    interrupt: true,
  });
  useAnnounce(words(acceptError, ACCEPT_REF), { interrupt: true });

  const accept = () => {
    if (lateMinutes === undefined) onAccept(false);
    else setConfirming(true);
  };

  const mapped = map !== undefined && map !== null;
  // Over a map the answer is a sheet as high as its content; it scrolls when large text leaves it less room.
  // The handle is drawn only, as on the board: nothing is under the fold to drag up.
  const sheet = mapped
    ? ({
        flexShrink: 1,
        marginTop: -theme.radius.xl,
        borderTopStartRadius: theme.radius.xl,
        borderTopEndRadius: theme.radius.xl,
        backgroundColor: theme.colors.surface,
        overflow: 'hidden',
      } as const)
    : ({ flex: 1 } as const);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ flex: 1 }} {...(confirming ? HIDDEN : {})}>
        {map}
        <View testID={mapped ? 'request-sheet' : undefined} style={sheet}>
          {mapped ? (
            <View
              testID="request-sheet-handle"
              {...HIDDEN}
              style={{
                alignSelf: 'center',
                marginTop: theme.space['3'],
                width: theme.space['7'],
                height: theme.space['1'],
                borderRadius: theme.radius.full,
                backgroundColor: theme.colors.onSurfaceVariant,
              }}
            />
          ) : null}
          <ScrollView
            style={{ flexGrow: mapped ? 0 : 1 }}
            contentContainerStyle={{
              paddingHorizontal: tokens.layout.gutter,
              // Under the grabber the name's own 48 dp box is room enough (M29).
              paddingTop: mapped ? 0 : theme.space['4'],
              paddingBottom: theme.space['4'],
              gap: theme.space['3'],
            }}
          >
            {/* With no map above it, the strip is the first thing under the status bar. */}
            {map === undefined || map === null ? <OfflineNoticeAtTop /> : <OfflineNotice />}
            {/* The name keeps its 48 dp, its words at the foot, so the date sits right under them (M29). */}
            <View
              testID="request-detail-header"
              style={{ flexDirection: 'row', alignItems: 'flex-end', gap: theme.space['3'] }}
            >
              <Avatar name={otherMember.name} photo={otherMember.photo ?? null} />
              <View style={{ flex: 1 }}>
                <Pressable
                  accessible
                  accessibilityRole={onOpenPerson === undefined ? 'header' : 'button'}
                  accessibilityLabel={heading}
                  accessibilityHint={
                    onOpenPerson === undefined ? undefined : t('person.open.a11yHint')
                  }
                  onPress={onOpenPerson}
                  android_ripple={
                    onOpenPerson === undefined
                      ? undefined
                      : { color: withAlpha(theme.colors.onSurface, RIPPLE) }
                  }
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    columnGap: theme.space['1'],
                    minHeight: theme.size.touchMin,
                    alignItems: 'center',
                    alignContent: 'flex-end',
                  }}
                >
                  <MemberName member={otherMember} />
                  <AppText role="body" style={{ color: theme.colors.onSurface }}>
                    {asked}
                  </AppText>
                </Pressable>
                <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                  {toCampus ? t('trip.line.short.to', day) : t('trip.line.short.from', day)}
                </AppText>
              </View>
            </View>
            <ReliabilityCounts reliability={otherMember.reliability} />
            {/* The quote's state changes while the driver looks: a reader hears it (review round 1). */}
            <View accessibilityLiveRegion="polite" testID="request-detail-stale">
              {stale ? <Line icon="status.info" text={t('request.detail.stale')} /> : null}
            </View>
            {lines.map((line) => (
              <Line
                key={line.icon}
                {...line}
                testID={line.late === true ? 'request-detail-late-icon' : undefined}
              />
            ))}
            <View
              accessibilityLiveRegion="polite"
              testID="request-detail-quote-state"
              style={{ gap: theme.space['3'] }}
            >
              {pending?.status === 'loading' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
                  <AppProgress />
                  <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                    {detail.kind === 'invite'
                      ? t('request.detail.quoting.invite')
                      : t('request.detail.quoting')}
                  </AppText>
                </View>
              ) : null}
              {pending?.status === 'error'
                ? (() => {
                    const { key, params } = errorText(pending.error, QUOTE_REF);
                    return (
                      <View style={{ alignItems: 'flex-start', gap: theme.space['1'] }}>
                        <Line icon="status.error" late alert text={t(key, params)} />
                        {onRetryQuote === undefined ? null : (
                          <AppButton
                            variant="text"
                            label={t('common.tryAgain')}
                            onPress={onRetryQuote}
                          />
                        )}
                      </View>
                    );
                  })()
                : null}
              {acceptError === undefined
                ? null
                : (() => {
                    const { key, params } = errorText(acceptError, ACCEPT_REF);
                    return <Line icon="status.error" late alert text={t(key, params)} />;
                  })()}
            </View>
            {cost}
            {detail.note === undefined ? null : (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space['3'],
                  padding: theme.space['3'],
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.elevation.level2,
                }}
              >
                <AppIcon name="note" size="sm" color="onSurfaceVariant" />
                <AppText role="secondary" style={{ color: theme.colors.onSurface, flexShrink: 1 }}>
                  {t('request.detail.note', { note: detail.note })}
                </AppText>
              </View>
            )}
          </ScrollView>
          <OfflineReason />
          <ActionBar
            start={{
              label: t('request.actions.decline'),
              onPress: onDecline,
              loading: busy === 'decline',
              disabled: busy === 'accept' || offline,
            }}
            primary={{
              label: t('request.actions.accept'),
              icon: 'accept',
              onPress: accept,
              loading: busy === 'accept',
              disabled: busy === 'decline' || pending !== undefined || offline,
            }}
          />
        </View>
        {mapped && onBack !== undefined ? (
          <FloatingBack onBack={onBack} testID="request.back" />
        ) : null}
      </View>
      <ConfirmSheet
        visible={confirming}
        title={t('request.acceptLate.title')}
        body={
          detail.kind === 'request' && !('pending' in detail) && lateMinutes !== undefined
            ? t('request.acceptLate.body', {
                name: otherMember.name,
                campus: trip.campus,
                time: formatTime(new Date(detail.campusEtaAt)),
                minutes: lateMinutes,
                promise: formatTime(new Date(detail.promiseAt)),
              })
            : undefined
        }
        confirm={{
          label: t('request.acceptLate.confirm'),
          icon: 'accept',
          busy: busy === 'accept',
          disabled: offline,
          onPress: () => onAccept(true),
        }}
        content={<OfflineReason />}
        cancelLabel={t('common.cancel')}
        onCancel={() => setConfirming(false)}
        testID="accept-anyway"
      />
    </View>
  );
}
