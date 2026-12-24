// Every component of the `ui` barrel, with the states its props give (07 §5, §11.6; pressed and focused show only
// under a finger or a keyboard). The sample people and places are made up.
import { tokens } from '@cousj/design-tokens';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import * as ui from '../../ui';
import { S } from './samples';

const noop = () => undefined;

/** Drawn nowhere here: the tab bar is a navigator and the sheets' host wraps the whole app. */
export const NOT_SHOWN = ['AppTabs', 'SheetHost'];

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
  ActionBar: () => (
    <Stack>
      <ui.ActionBar primary={{ label: S.publishTrip, onPress: noop }} />
      <ui.ActionBar
        primary={{ label: S.requestSeat, onPress: noop, loading: true }}
        start={{ label: S.changeTime, onPress: noop }}
        text={{ label: S.notNow, onPress: noop }}
      />
      <ui.ActionBar primary={{ label: S.publishTrip, onPress: noop, disabled: true }} />
    </Stack>
  ),
  AppButton: () => (
    <Stack>
      {VARIANTS.map((variant) => (
        <ui.AppButton key={variant} variant={variant} label={variant} onPress={noop} />
      ))}
      <ui.AppButton size="lg" icon="action.find" label={S.largeWithAnIcon} onPress={noop} />
      <ui.AppButton label={S.disabled} disabled onPress={noop} />
      <ui.AppButton label={S.loading} loading onPress={noop} />
    </Stack>
  ),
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
  AppProgress: () => <ui.AppProgress accessibilityLabel={S.loading} />,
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
};

const styles = StyleSheet.create({ stack: { gap: tokens.space[2] } });
