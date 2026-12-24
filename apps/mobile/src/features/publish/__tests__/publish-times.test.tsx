// M16's times at the edges of the day (05 M16, M18, S0-101; 03 DL-6, DL-16; B28 fixes): an error never names a
// time the page would refuse, and a draft left open past midnight in Beirut moves to today. The clock is a prop,
// so nothing depends on the machine's day.
import { act, screen } from '@testing-library/react-native';
import { useEffect, useReducer, useState } from 'react';
import type { CampusOption } from '../../../ui';
import { renderWithI18n } from '../../../test/render';
import { initialPublishForm, publishFormReducer, type PublishForm } from '../form';
import { DEFAULT_PUBLISH_RULES } from '../publish-server';
import { PublishRouteScreen } from '../screens/PublishRouteScreen';

const CAMPUSES: CampusOption[] = [
  {
    id: 'id-CXA',
    code: 'CXA',
    short_name: 'CXA North Hill',
    name: 'Health Sciences Campus',
    aliases: [],
    address: 'North Hill, Rue des Pins',
    sort: 1,
  },
];
const onNext = jest.fn();

function Screen({
  initial,
  now,
  onDay,
}: {
  initial: PublishForm;
  now: Date;
  onDay?: (day: string) => void;
}) {
  const [form, dispatch] = useReducer(publishFormReducer, initial);
  useEffect(() => {
    onDay?.(form.day);
  }, [form.day, onDay]);
  return (
    <PublishRouteScreen
      form={form}
      dispatch={dispatch}
      campuses={CAMPUSES}
      now={now}
      rules={DEFAULT_PUBLISH_RULES}
      usualDurationS={22 * 60}
      onPressPlace={jest.fn()}
      onBack={jest.fn()}
      onNext={onNext}
    />
  );
}
const draft = (now: Date, patch: Partial<PublishForm>): PublishForm => ({
  ...initialPublishForm(now, 'id-CXA'),
  place: { label: 'Zouk Mosbeh, main road', lat: 33.95, lng: 35.62 },
  ...patch,
});
const next = () => screen.getByRole('button', { name: 'Next' });
/** The "… or later" time the page names, or null when it names none. */
const named = () => {
  const line = screen.queryByText(/ or later$/);
  return line === null
    ? null
    : (/(\d\d:\d\d) or later$/.exec(String(line.props.children))?.[1] ?? null);
};

/** The page never names a time that it then refuses. */
async function theNamedTimeIsAccepted(now: Date, form: PublishForm, field: 'leaveAt' | 'arriveBy') {
  const first = await renderWithI18n(<Screen initial={form} now={now} />);
  const time = named();
  await first.unmount();
  if (time === null) return; // naming none is fine: no time of this day can do
  await renderWithI18n(<Screen initial={{ ...form, [field]: time }} now={now} />);
  const state = next().props.accessibilityState as { disabled?: boolean } | undefined;
  expect({ named: time, nextEnabled: state?.disabled !== true }).toEqual({
    named: time,
    nextEnabled: true,
  });
}

describe('the time an error names', () => {
  it('control: at 09:41 the named departure is accepted', async () => {
    const now = new Date('2026-12-14T07:41:00Z');
    await theNamedTimeIsAccepted(
      now,
      draft(now, { direction: 'from_campus', leaveAt: '09:50' }),
      'leaveAt',
    );
  });

  it('late evening: at 22:40 the named departure is accepted', async () => {
    const now = new Date('2026-12-14T20:40:00Z');
    await theNamedTimeIsAccepted(
      now,
      draft(now, { direction: 'from_campus', leaveAt: '22:50' }),
      'leaveAt',
    );
  });

  it('near midnight: at 23:45 the named departure is accepted', async () => {
    const now = new Date('2026-12-14T21:45:00Z');
    await theNamedTimeIsAccepted(
      now,
      draft(now, { direction: 'from_campus', leaveAt: '22:50' }),
      'leaveAt',
    );
  });

  it('a late trip to the campus: the named arrival is accepted', async () => {
    const now = new Date('2026-12-14T07:41:00Z');
    await theNamedTimeIsAccepted(
      now,
      draft(now, { direction: 'to_campus', leaveAt: '22:45', arriveBy: '22:50' }),
      'arriveBy',
    );
  });
});

describe('when no time of the day can do', () => {
  it('at 22:40 says the departure is too soon, naming no time', async () => {
    const now = new Date('2026-12-14T20:40:00Z');
    await renderWithI18n(
      <Screen initial={draft(now, { direction: 'from_campus', leaveAt: '22:50' })} now={now} />,
    );
    expect(
      screen.getByText('This is too soon to leave. Choose a later time or another day.'),
    ).toBeOnTheScreen();
  });

  it('after a 22:45 departure says the arrival is too early, naming no time', async () => {
    const now = new Date('2026-12-14T07:41:00Z');
    await renderWithI18n(
      <Screen
        initial={draft(now, { leaveAt: '22:45', arriveBy: '22:50', direction: 'to_campus' })}
        now={now}
      />,
    );
    expect(
      screen.getByText('Your latest arrival is too early for this drive. Choose a later time.'),
    ).toBeOnTheScreen();
  });
});

describe('a draft left open past midnight in Beirut', () => {
  it('still has a day chosen, one that can be published', async () => {
    const evening = new Date('2026-12-14T21:50:00Z'); // Mon 14 Dec, 23:50
    const morning = new Date('2026-12-15T05:00:00Z'); // Tue 15 Dec, 07:00
    const initial = draft(evening, { direction: 'from_campus' });
    let setClock: (now: Date) => void = () => undefined;
    function Clocked() {
      const [now, setNow] = useState(evening);
      useEffect(() => {
        setClock = setNow;
      }, []);
      return <Screen initial={initial} now={now} />;
    }
    await renderWithI18n(<Clocked />);
    expect(screen.getByRole('radio', { name: 'Today' })).toBeChecked();
    await act(() => setClock(morning));
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(1);
  });

  it('keeps the weekday of a weekly draft: the same day next week', async () => {
    const evening = new Date('2026-12-14T21:50:00Z'); // Mon 14 Dec, 23:50
    const morning = new Date('2026-12-15T05:00:00Z'); // Tue 15 Dec, 07:00
    const initial = { ...draft(evening, { direction: 'from_campus' }), repeat: true };
    let day = initial.day;
    await renderWithI18n(<Screen initial={initial} now={morning} onDay={(next) => (day = next)} />);
    expect(day).toBe('2026-12-21'); // Monday, not Tuesday
  });

  it('does not refuse 08:30 at 07:00 with "07:30 or later"', async () => {
    const evening = new Date('2026-12-14T21:50:00Z');
    const morning = new Date('2026-12-15T05:00:00Z');
    await renderWithI18n(
      <Screen
        initial={draft(evening, { direction: 'from_campus', leaveAt: '08:30' })}
        now={morning}
      />,
    );
    expect(screen.queryByText('Leave at least 30 min from now: 07:30 or later')).toBeNull();
  });
});
