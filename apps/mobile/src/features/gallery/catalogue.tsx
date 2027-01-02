// Every component of the `ui` barrel, with the states its props give (07 §5, §11.6; pressed and focused show only
// under a finger or a keyboard). The sample people and places are made up.
import { tokens } from '@cousj/design-tokens';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';
import * as ui from '../../ui';
import { S } from './samples';

const noop = () => undefined;
const at = (time: string) => new Date(`2027-01-11T${time}:00+02:00`);

/** Drawn nowhere here: the tab bar is a navigator and the sheets' host wraps the whole app. */
export const NOT_SHOWN = ['AppTabs', 'SheetHost'];

/**
 * On, the samples that animate for good are drawn without their animation: a looping spinner never lets the screen
 * settle, which e2e/maestro/gallery.yaml waits for before it swipes and looks.
 */
export const Still = createContext(false);

export function Heading({ title }: { title: string }) {
  return (
    <ui.AppText role="sectionTitle" accessibilityRole="header">
      {title}
    </ui.AppText>
  );
}

/** A component that opens over the page: a button shows it, and it closes itself. */
function Opens({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ui.AppButton variant="tertiary" label={label} onPress={() => setOpen(true)} />
      {open ? children(() => setOpen(false)) : null}
    </>
  );
}

/** Throwaway (never merged): a field to type in while the sheet is painted again. */
function ProofField() {
  const [text, setText] = useState('');
  return (
    <ui.AppTextField
      label={S.noteToTheDriver}
      value={text}
      onChangeText={setText}
      testID="proof-field"
    />
  );
}

/** A busy sheet lets nobody out (07 §5.10), so this one leaves by itself. */
function BusySheet({ close }: { close: () => void }) {
  useEffect(() => {
    const timer = setTimeout(close, 3000);
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ui.ConfirmSheet
      visible
      title={S.cancelThisTrip}
      confirm={{ label: S.cancelTrip, busy: true, onPress: noop }}
      cancelLabel={S.keepIt}
      onCancel={close}
    />
  );
}

function Stack({ children }: { children: ReactNode }) {
  return <View style={styles.stack}>{children}</View>;
}

const VARIANTS = [
  'primary',
  'secondary',
  'tertiary',
  'text',
  'destructive',
  'destructiveText',
] as const;

const CAMPUSES = [
  {
    id: 'c1',
    code: 'CST',
    short_name: 'CST Mar Roukoz',
    name: 'Sciences and technology',
    aliases: [],
    address: 'Mar Roukoz',
    sort: 1,
  },
  {
    id: 'c2',
    code: 'CSM',
    short_name: 'CSM Damascus Road',
    name: 'Medical sciences',
    aliases: [],
    address: 'Damascus Road',
    sort: 2,
  },
];

function useSample() {
  const [on, setOn] = useState(false);
  const [seats, setSeats] = useState(2);
  const [text, setText] = useState('');
  return { on, setOn, seats, setSeats, text, setText };
}

export const catalogue: Record<string, ComponentType> = {
  ActionBar: () => {
    const still = useContext(Still);
    return (
      <Stack>
        <ui.ActionBar primary={{ label: S.publishTrip, onPress: noop }} />
        <ui.ActionBar
          primary={{ label: S.requestSeat, onPress: noop, loading: !still }}
          start={{ label: S.changeTime, onPress: noop }}
          text={{ label: S.notNow, onPress: noop }}
        />
        <ui.ActionBar primary={{ label: S.publishTrip, onPress: noop, disabled: true }} />
      </Stack>
    );
  },
  AppButton: () => {
    const still = useContext(Still);
    return (
      <Stack>
        {VARIANTS.map((variant) => (
          <ui.AppButton key={variant} variant={variant} label={variant} onPress={noop} />
        ))}
        <ui.AppButton size="lg" icon="action.find" label={S.largeWithAnIcon} onPress={noop} />
        <ui.AppButton label={S.disabled} disabled onPress={noop} />
        <ui.AppButton label={S.loading} loading={!still} onPress={noop} />
      </Stack>
    );
  },
  AppIcon: () => (
    <Stack>
      <ui.AppIcon name="campus" />
      <ui.AppIcon name="campus" color="primary" accessibilityLabel={S.campus} />
    </Stack>
  ),
  AppIconButton: () => (
    <Stack>
      <ui.AppIconButton icon="back" accessibilityLabel={S.back} onPress={noop} />
      <ui.AppIconButton icon="share" accessibilityLabel={S.share} outlined onPress={noop} />
      <ui.AppIconButton icon="send" accessibilityLabel={S.send} filled onPress={noop} />
      <ui.AppIconButton icon="call" accessibilityLabel={S.call} disabled onPress={noop} />
    </Stack>
  ),
  AppProgress: () =>
    useContext(Still) ? (
      <ui.AppText role="caption">{S.spinnerHeldStill}</ui.AppText>
    ) : (
      <ui.AppProgress accessibilityLabel={S.loading} />
    ),
  AppSnackbar: () => (
    <Opens label={S.showTheSnackbar}>
      {(close) => (
        <ui.AppSnackbar
          visible
          message={S.seatAccepted}
          onDismiss={close}
          action={{ label: S.undo, onPress: close }}
        />
      )}
    </Opens>
  ),
  AppText: () => (
    <Stack>
      <ui.AppText role="screenTitle">{S.screenTitle}</ui.AppText>
      <ui.AppText role="body">{S.bodyText}</ui.AppText>
    </Stack>
  ),
  AppTextField: () => {
    const { text, setText } = useSample();
    return (
      <Stack>
        <ui.AppTextField
          label={S.meetingPoint}
          value={text}
          onChangeText={setText}
          helper={S.aPublicPlace}
        />
        <ui.AppTextField label={S.withAnError} value="x" onChangeText={noop} error={S.tooShort} />
        <ui.AppTextField label={S.readOnly} value="Kaslik" onChangeText={noop} readOnly />
      </Stack>
    );
  },
  AttestationItem: () => {
    const { on, setOn } = useSample();
    return (
      <Stack>
        <ui.AttestationItem label={S.iAm18OrOlder} checked={on} onChange={setOn} />
        <ui.AttestationItem label={S.checkedAndDisabled} checked disabled onChange={noop} />
        <ui.AttestationItem label={S.iAm18OrOlder} dense checked={false} onChange={noop} />
      </Stack>
    );
  },
  AttributionControl: () => <ui.AttributionControl />,
  Avatar: () => (
    <Stack>
      <ui.Avatar name={S.mayaKhoury} />
      <ui.Avatar name={S.karimHaddad} size="lg" />
    </Stack>
  ),
  CampusPicker: () => (
    <ui.CampusPicker campuses={CAMPUSES} recentIds={['c2']} selectedId="c1" onSelect={noop} />
  ),
  Card: () => (
    <Stack>
      <ui.Card>
        <ui.AppText role="body">{S.aPlainCard}</ui.AppText>
      </ui.Card>
      <ui.Card outlined onPress={noop} accessibilityLabel={S.aCardThatOpens}>
        <ui.AppText role="body">{S.aCardThatOpens}</ui.AppText>
      </ui.Card>
      <ui.Card disabled>
        <ui.AppText role="body">{S.disabled}</ui.AppText>
      </ui.Card>
    </Stack>
  ),
  ChatBubble: () => (
    <Stack>
      <ui.ChatBubble text={S.onMyWay} author={S.mayaKhoury} time={S.t0731} mine={false} />
      <ui.ChatBubble text={S.seeYou} author={S.you} time={S.t0732} mine state="sending" />
      <ui.ChatBubble
        text={S.atTheGate}
        author={S.you}
        time={S.t0733}
        mine
        state="read"
        quickReply
      />
      <ui.ChatBubble
        text={S.runningLate}
        author={S.you}
        time={S.t0734}
        mine
        state="failed"
        onRetry={noop}
      />
      <ui.ChatBubble text={S.seeYou} author={S.you} time="07:35" mine state="sent" />
    </Stack>
  ),
  ChatComposer: () => {
    const { text, setText } = useSample();
    return (
      <Stack>
        <ui.ChatComposer value={text} onChangeText={setText} onSend={noop} />
        <ui.ChatComposer value={S.onMyWay} onChangeText={noop} onSend={noop} sending />
      </Stack>
    );
  },
  ConfirmSheet: () => (
    <Stack>
      <Opens label={S.showTheConfirmSheet}>
        {(close) => (
          <ui.ConfirmSheet
            visible
            title={S.cancelThisTrip}
            body={S.yourPassengersAreToldAtOnce}
            confirm={{ label: S.cancelTrip, destructive: true, onPress: close }}
            cancelLabel={S.keepIt}
            onCancel={close}
          />
        )}
      </Opens>
      <Opens label={S.showTheBusySheet}>{(close) => <BusySheet close={close} />}</Opens>
      <Opens label={S.showTheDisabledSheet}>
        {(close) => (
          <ui.ConfirmSheet
            visible
            title={S.cancelThisTrip}
            confirm={{ label: S.cancelTrip, disabled: true, onPress: noop }}
            cancelLabel={S.keepIt}
            onCancel={close}
          />
        )}
      </Opens>
    </Stack>
  ),
  CountBadge: () => (
    <Stack>
      <ui.CountBadge count={3} accessibilityLabel={S.t3ToAnswer} />
      <ui.CountBadge count={12} accessibilityLabel={S.t12ToAnswer} />
      <ui.CountBadge count={2} variant="card" />
    </Stack>
  ),
  DateChips: () => {
    const [day, setDay] = useState('mon');
    return (
      <ui.DateChips
        options={[
          { value: 'mon', label: S.mon11 },
          { value: 'tue', label: S.tue12 },
        ]}
        value={day}
        onChange={setDay}
      />
    );
  },
  Divider: () => <ui.Divider />,
  DropdownField: () => {
    const { seats, setSeats } = useSample();
    return (
      <Stack>
        <ui.DropdownField
          label={S.seats}
          placeholder={S.seats}
          options={[
            { value: '1', label: S.onMyWay },
            { value: '2', label: S.atTheGate },
          ]}
          selected={String(seats)}
          onSelect={(value) => setSeats(Number(value))}
          testID="gallery-dropdown"
        />
      </Stack>
    );
  },
  EmptyState: () => (
    <Stack>
      <ui.EmptyState icon="inbox" text={S.nothingHereYet} />
      <ui.EmptyState
        icon="action.find"
        text={S.noTripsFound}
        primary={{ label: S.postARideRequest, onPress: noop }}
        secondary={{ label: S.changeTime, onPress: noop }}
      />
    </Stack>
  ),
  EnvRibbon: () => (
    <Stack>
      <ui.EnvRibbon appEnv="development" />
      <ui.EnvRibbon appEnv="staging" />
      <ui.EnvRibbon appEnv="e2e" />
    </Stack>
  ),
  ErrorState: () => (
    <Stack>
      <ui.ErrorState text={S.weCanTLoadYourTrips} onRetry={noop} onHelp={noop} />
      <ui.ErrorState loaded onRetry={noop} />
      <ui.ErrorState loaded retrying onRetry={noop} />
    </Stack>
  ),
  IconTile: () => (
    <Stack>
      <ui.IconTile name="campus" />
      <ui.IconTile name="privacy" inRow />
    </Stack>
  ),
  IconToggle: () => {
    const { on, setOn } = useSample();
    return (
      <ui.IconToggle icon="rating.on" label={S.onMyWay} checked={on} onPress={() => setOn(!on)} />
    );
  },
  ListRow: () => (
    <Stack>
      <ui.ListRow
        title={S.settings}
        leading={<ui.IconTile name="privacy" inRow />}
        onPress={noop}
      />
      <ui.ListRow
        overline={S.account}
        title={S.deleteAccount}
        supporting={S.cannotBeUndone}
        destructive
        onPress={noop}
      />
      <ui.ListRow title={S.disabled} disabled onPress={noop} />
    </Stack>
  ),
  MandatorySheet: () => (
    <Opens label={S.showTheMandatorySheet}>
      {(close) => (
        <ui.MandatorySheet visible>
          <ui.AppButton label={S.accept} onPress={close} />
        </ui.MandatorySheet>
      )}
    </Opens>
  ),
  MapControls: () => (
    <ui.MapControls onZoomIn={noop} onZoomOut={noop} onFitRoute={noop} onLocate={noop} />
  ),
  // It fills its parent (it stands where a map would), so the gallery gives it a map's place.
  MapUnavailable: () => (
    <View testID="gallery-map-frame" style={styles.mapFrame}>
      <ui.MapUnavailable />
    </View>
  ),
  ModalSheet: () => (
    <Opens label={S.showTheSheet}>
      {(close) => (
        <ui.ModalSheet visible onDismiss={close}>
          <ProofField />
          <ui.AppButton variant="text" label={S.close} onPress={close} />
        </ui.ModalSheet>
      )}
    </Opens>
  ),
  NoteField: () => {
    const { text, setText } = useSample();
    return <ui.NoteField label={S.noteToTheDriver} value={text} onChangeText={setText} />;
  },
  NotificationRow: () => (
    <Stack>
      <ui.NotificationRow
        icon="seats"
        goodNews
        unread
        title={S.seatAccepted}
        description={S.mon11Jan}
        time={S.t0710}
        onPress={noop}
      />
      <ui.NotificationRow
        icon="inbox"
        unread={false}
        title={S.newMessage}
        time={S.yesterday}
        onPress={noop}
      />
    </Stack>
  ),
  OfflineBanner: () => (
    <Stack>
      <ui.OfflineBanner updated={S.t0710} />
      <ui.OfflineBanner line />
    </Stack>
  ),
  PermissionState: () => (
    <ui.PermissionState kind="location" onOpenSettings={noop} onClose={noop} />
  ),
  PersonRow: () => (
    <Stack>
      <ui.PersonRow name={S.mayaKhoury} verified onPress={noop} />
      <ui.PersonRow name={S.karimHaddad} verified={false} />
    </Stack>
  ),
  QuickReplies: () => (
    <Stack>
      <ui.QuickReplies
        replies={[
          { code: 'a', label: S.onMyWay },
          { code: 'b', label: S.atTheGate },
        ]}
        onSend={noop}
      />
      <ui.QuickReplies replies={[{ code: 'a', label: S.disabled }]} disabled onSend={noop} />
    </Stack>
  ),
  RadioRow: () => {
    const { seats, setSeats } = useSample();
    return (
      <Stack>
        <ui.RadioRow label={S.onMyWay} checked={seats === 1} onPress={() => setSeats(1)} />
        <ui.RadioRow label={S.atTheGate} checked={seats === 2} onPress={() => setSeats(2)} />
        <ui.RadioRow label={S.disabled} checked={false} disabled onPress={noop} />
      </Stack>
    );
  },
  RouteCard: () => (
    <Stack>
      <ui.RouteCard
        direction="to_campus"
        campus={S.cstMarRoukoz}
        place={S.kaslik}
        onChangeDirection={noop}
        onPressPlace={noop}
        onPressCampus={noop}
      />
      <ui.RouteCard
        direction="from_campus"
        campus={null}
        place={null}
        forDriver
        onChangeDirection={noop}
        onPressPlace={noop}
        onPressCampus={noop}
      />
    </Stack>
  ),
  SeatStepper: () => {
    const { seats, setSeats } = useSample();
    return <ui.SeatStepper label={S.seats} value={seats} onChange={setSeats} />;
  },
  SectionHeader: () => <ui.SectionHeader title={S.upcoming} />,
  StarPicker: () => {
    const { seats, setSeats } = useSample();
    return (
      <ui.StarPicker
        label={S.stars}
        value={seats}
        onChange={setSeats}
        starLabel={(n) => `${n} ${S.stars}`}
      />
    );
  },
  Skeleton: () => (
    <Stack>
      <ui.Skeleton screen={S.trips} rows={2} />
      <ui.Skeleton screen={S.profile} rows={2} layout="profile" />
    </Stack>
  ),
  StatusChip: () => (
    <Stack>
      {(['success', 'neutral', 'error', 'primary', 'warning', 'info'] as const).map((ink) => (
        <ui.StatusChip key={ink} ink={ink} icon="time" label={ink} />
      ))}
    </Stack>
  ),
  StatusStrip: () => (
    <Stack>
      {(['test', 'warning', 'info', 'neutral', 'error'] as const).map((kind) => (
        <ui.StatusStrip key={kind} kind={kind} text={kind} />
      ))}
      <ui.StatusStrip
        kind="info"
        text={S.tripChanged}
        detail={S.newTime0745}
        action="review"
        onPress={noop}
      />
      <ui.StatusStrip kind="error" text={S.notSaved} action="retry" busy onPress={noop} />
      <ui.StatusStrip kind="neutral" line={false} text={S.neutral2} />
    </Stack>
  ),
  StopList: () => (
    <ui.StopList
      stops={[
        { kind: 'origin', at: at('07:20'), place: S.kaslik, name: S.mayaK },
        {
          kind: 'pickup',
          index: 1,
          at: at('07:30'),
          who: 'rider',
          name: S.karimH,
          place: S.antelias,
          status: 'boarded',
        },
        { kind: 'pickup', index: 2, at: at('07:35'), who: 'you', place: S.dbayeh },
        { kind: 'pickup', index: 3, who: 'prospect', area: S.jdeideh },
        {
          kind: 'pickup',
          index: 4,
          at: at('07:40'),
          who: 'rider',
          name: S.karimH,
          place: S.antelias,
          status: 'waiting',
        },
        {
          kind: 'pickup',
          index: 5,
          at: at('07:42'),
          who: 'rider',
          name: S.karimH,
          place: S.antelias,
          status: 'no_show',
        },
        {
          kind: 'dropoff',
          index: 6,
          at: at('07:50'),
          who: 'rider',
          name: S.karimH,
          place: S.antelias,
          status: 'dropped',
        },
        { kind: 'campus', at: at('07:55'), campus: S.cstMarRoukoz },
      ]}
      promise={{ campus: S.cstMarRoukoz, at: at('07:55') }}
    />
  ),
  SwitchRow: () => {
    const { on, setOn } = useSample();
    return (
      <Stack>
        <ui.SwitchRow
          label={S.acceptInvites}
          supporting={S.driversMayInviteYou}
          checked={on}
          onChange={setOn}
        />
        <ui.SwitchRow label={S.disabled} checked disabled onChange={noop} />
        <ui.SwitchRow label={S.disabled} checked={false} disabled onChange={noop} />
      </Stack>
    );
  },
  TimeField: () => {
    const [time, setTime] = useState<string | null>(null);
    return (
      <Stack>
        <ui.TimeField
          label={S.departure}
          value={time}
          pickerStart={at('07:00')}
          onChange={setTime}
        />
        <ui.TimeField
          label={S.withAnError}
          value="06:00"
          pickerStart={at('07:00')}
          onChange={noop}
          error={S.tooEarly}
        />
      </Stack>
    );
  },
  ToggleChip: () => {
    const { on, setOn } = useSample();
    return (
      <Stack>
        <ui.ToggleChip label={S.monday} checked={on} onChange={setOn} />
        <ui.ToggleChip label={S.disabled} checked disabled onChange={noop} />
        <ui.ToggleChip kind="radio" label={S.monday} checked onChange={noop} />
      </Stack>
    );
  },
  TripCard: () => (
    <Stack>
      <ui.TripCard
        direction="to_campus"
        campus={{ shortName: S.cstMarRoukoz, code: 'CST' }}
        driver={{ name: S.mayaKhoury, verified: true }}
        seatsLeft={2}
        pickupEtaAt={at('07:39')}
        latestArrivalAt={at('07:55')}
        onPress={noop}
        onDriverPress={noop}
      />
      <ui.TripCard
        direction="from_campus"
        campus={{ shortName: S.csmDamascusRoad, code: 'CSM' }}
        driver={{ name: S.karimHaddad, verified: false }}
        seatsLeft={null}
        departsAt={at('16:00')}
        onDriverPress={noop}
      />
      <ui.TripCard
        direction="from_campus"
        campus={{ shortName: S.csmDamascusRoad, code: 'CSM' }}
        driver={{ name: S.mayaKhoury, verified: true }}
        seatsLeft={0}
        departsAt={at('17:00')}
        onDriverPress={noop}
      />
    </Stack>
  ),
  TripRow: () => (
    <Stack>
      <ui.TripRow
        side="riding"
        person={S.mayaKhoury}
        verified
        place={S.cstMarRoukoz}
        time={S.t0740}
        status={{ ink: 'success', icon: 'time', label: S.accepted }}
        onPress={noop}
      />
      <ui.TripRow
        side="driving"
        passengers={S.t2Booked}
        place={S.kaslik}
        time={S.t1600}
        repeat={S.monWed}
        status={{ ink: 'neutral', icon: 'repeat', label: S.scheduled }}
        onPress={noop}
      />
    </Stack>
  ),
  VerifiedBadge: () => (
    <Stack>
      <ui.VerifiedBadge verified variant="inline" />
      <ui.VerifiedBadge verified variant="card" />
    </Stack>
  ),
  WhereToCard: () => <ui.WhereToCard onWhereTo={noop} onOffer={noop} />,
};

const styles = StyleSheet.create({
  stack: { gap: tokens.space[2] },
  mapFrame: { height: tokens.space[8] * 4 },
});
