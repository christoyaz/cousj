// Skeleton (07 §5.11 "Loading", S0-70; 05 §4.1 S-LOAD, §4.6): after 300 ms, and never for a faster answer,
// placeholder rows shaped like a TripRow (the 44 dp tile and three bars) in the skeleton colour, hidden from
// the screen reader; "Loading <screen title>" is said once per sentence, politely: a live region on Android,
// one queued announcement on iOS (05 §14, 4.1.3), and again only for a new screen title. Unmounted before
// its 300 ms it draws and says nothing, and its timer goes with it. Static in this part: the pulse comes
// with the first animated piece.
import { tokens } from '@cousj/design-tokens';
import { pseudoLocalize } from '@cousj/i18n';
import { act, fireEvent, isHiddenFromAccessibility, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { renderWithI18n, visibleTexts } from '../test/render';
import { AppButton } from './AppButton';
import { Skeleton } from './Skeleton';

const ID = 'skeleton';
const LOADING = 'Loading Trips';
const SENTENCE = 'Loading {{screen}}';
const AGAIN = 'Draw again';
const LOADED = 'Loaded';
const MORE = 'More rows';
const RENAME = 'Another screen';
const hidden = { includeHiddenElements: true } as const;
const tiles = () => screen.queryAllByTestId(`${ID}-tile`, hidden);
const bars = () => screen.queryAllByTestId(`${ID}-bar`, hidden);

/** Lets `ms` of the fake clock pass, with the renders it causes. */
const pass = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
};

/** The timers still waiting once those due now have run (a render and an act each leave some of their own). */
const waiting = () => {
  jest.advanceTimersByTime(0);
  return jest.getTimerCount();
};

/** A screen that draws again with the same skeleton. */
function Screen() {
  const [draws, setDraws] = useState(0);
  return (
    <>
      <Skeleton screen="Trips" rows={3} />
      <AppButton label={AGAIN} onPress={() => setDraws(draws + 1)} />
    </>
  );
}

/** A screen whose answer comes: the skeleton leaves. */
function Answered() {
  const [loading, setLoading] = useState(true);
  return (
    <>
      {loading ? <Skeleton screen="Trips" rows={3} /> : null}
      <AppButton label={LOADED} onPress={() => setLoading(false)} />
    </>
  );
}

/** A screen that draws its skeleton with more rows, then under another title. */
function Changing() {
  const [title, setTitle] = useState('Trips');
  const [rows, setRows] = useState(3);
  return (
    <>
      <Skeleton screen={title} rows={rows} />
      <AppButton label={MORE} onPress={() => setRows(5)} />
      <AppButton label={RENAME} onPress={() => setTitle('Requests')} />
    </>
  );
}

describe('Skeleton (07 §5.11 "Loading"; 05 §4.1 S-LOAD)', () => {
  let announce: jest.SpyInstance;
  let announcePlain: jest.SpyInstance;
  beforeEach(() => {
    jest.useFakeTimers();
    // React Native's Jest preset already mocks them: clear the calls of the test before.
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
    announcePlain = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announcePlain.mockClear();
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('draws nothing before 300 ms, so a fast answer never flashes', async () => {
    await renderWithI18n(<Skeleton screen="Trips" rows={3} />);
    expect(screen.queryByTestId(ID)).toBeNull();
    expect(tiles()).toEqual([]);
    expect(bars()).toEqual([]);
    await pass(299);
    expect(screen.queryByTestId(ID)).toBeNull();
    expect(tiles()).toEqual([]);
    expect(bars()).toEqual([]);
    expect(screen.queryByLabelText(LOADING)).toBeNull();
  });

  it('draws its rows at 300 ms: each the tile and three bars, and no word', async () => {
    await renderWithI18n(<Skeleton screen="Trips" rows={3} />);
    await pass(300);
    expect(screen.getByTestId(ID)).toBeOnTheScreen();
    expect(tiles()).toHaveLength(3);
    expect(bars()).toHaveLength(9);
    expect(visibleTexts()).toEqual([]);
  });

  it('takes the number of rows from its prop', async () => {
    const one = await renderWithI18n(<Skeleton screen="Trips" rows={1} />);
    await pass(300);
    expect(tiles()).toHaveLength(1);
    expect(bars()).toHaveLength(3);
    await one.unmount();
    await renderWithI18n(<Skeleton screen="Trips" rows={5} />);
    await pass(300);
    expect(tiles()).toHaveLength(5);
    expect(bars()).toHaveLength(15);
  });

  it('draws every shape in the skeleton colour, hidden from the screen reader', async () => {
    await renderWithI18n(<Skeleton screen="Trips" rows={3} />);
    await pass(300);
    const shapes = [...tiles(), ...bars()];
    expect(shapes).toHaveLength(12);
    for (const shape of shapes) {
      expect(shape).toHaveStyle({ backgroundColor: tokens.color.ext.skeleton });
      expect(isHiddenFromAccessibility(shape)).toBe(true);
    }
  });

  it('shapes a row like a TripRow: the 44 dp row tile at its radius, then three bars', async () => {
    await renderWithI18n(<Skeleton screen="Trips" rows={1} />);
    await pass(300);
    expect(tiles()[0]).toHaveStyle({
      width: tokens.size.iconTileRow,
      height: tokens.size.iconTileRow,
      borderRadius: tokens.radius.tile,
    });
    // The S3-States board's bars (S0-70): the place, the time, the person.
    expect(bars()[0]).toHaveStyle({ width: 150, height: 14 });
    expect(bars()[1]).toHaveStyle({ width: 200, height: 12 });
    expect(bars()[2]).toHaveStyle({ width: 80, height: 12 });
  });

  // 05 §4.1 S-LOAD: "shaped like the final layout". M15 is a centred header, then one-line rows (S11-Profile).
  it('in the profile form, shapes M15: the round avatar, the name, Edit profile, then one-line rows', async () => {
    await renderWithI18n(<Skeleton screen="Profile" rows={4} layout="profile" />);
    await pass(300);
    expect(screen.getByLabelText('Loading Profile')).toBeOnTheScreen();
    expect(tiles()).toEqual([]);
    expect(screen.getByTestId(`${ID}-avatar`, hidden)).toHaveStyle({
      width: tokens.size.avatarLg,
      height: tokens.size.avatarLg,
      borderRadius: tokens.radius.full,
    });
    expect(screen.getByTestId(`${ID}-button`, hidden)).toHaveStyle({
      height: tokens.size.buttonMd,
      borderRadius: tokens.radius.full,
    });
    const rows = screen.getAllByTestId(`${ID}-row`, hidden);
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row).toHaveStyle({ minHeight: tokens.layout.listRowOneLine });
    }
    expect(screen.getAllByTestId(`${ID}-icon`, hidden)).toHaveLength(4);
    const shapes = [
      ...screen.getAllByTestId(`${ID}-avatar`, hidden),
      ...screen.getAllByTestId(`${ID}-button`, hidden),
      ...screen.getAllByTestId(`${ID}-icon`, hidden),
      ...bars(),
    ];
    expect(bars()).toHaveLength(5);
    for (const shape of shapes) {
      expect(shape).toHaveStyle({ backgroundColor: tokens.color.ext.skeleton });
      expect(isHiddenFromAccessibility(shape)).toBe(true);
    }
    expect(visibleTexts()).toEqual([]);
  });

  it('Android: a polite live region named "Loading Trips" once it shows, with no announcement call', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<Skeleton screen="Trips" rows={3} />);
    await pass(300);
    expect(screen.getAllByLabelText(LOADING)).toHaveLength(1);
    expect(screen.getByLabelText(LOADING)).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(screen.getByLabelText(LOADING)).toBe(screen.getByTestId(ID));
    expect(announce.mock.calls).toEqual([]);
    expect(announcePlain.mock.calls).toEqual([]);
  });

  it('iOS: "Loading Trips" is announced once, queued, when it shows, not before and not on a new draw', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(<Screen />);
    await pass(299);
    expect(announce.mock.calls).toEqual([]);
    await pass(1);
    expect(tiles()).toHaveLength(3);
    expect(announce.mock.calls).toEqual([[LOADING, { queue: true }]]);
    await fireEvent.press(screen.getByRole('button', { name: AGAIN }));
    await pass(1000);
    expect(tiles()).toHaveLength(3);
    expect(announce.mock.calls).toEqual([[LOADING, { queue: true }]]);
    expect(announcePlain.mock.calls).toEqual([]);
  });

  it.each(['ios', 'android'] as const)(
    '%s: gone before its 300 ms, it draws nothing and says nothing',
    async (os) => {
      jest.replaceProperty(Platform, 'OS', os);
      await renderWithI18n(<Answered />);
      await pass(299);
      await fireEvent.press(screen.getByRole('button', { name: LOADED }));
      await pass(1000);
      expect(screen.queryByTestId(ID)).toBeNull();
      expect(tiles()).toEqual([]);
      expect(bars()).toEqual([]);
      expect(screen.queryByLabelText(LOADING)).toBeNull();
      expect(announce.mock.calls).toEqual([]);
      expect(announcePlain.mock.calls).toEqual([]);
    },
  );

  it('takes its timer with it when it leaves before its 300 ms', async () => {
    const view = await renderWithI18n(<Skeleton screen="Trips" rows={3} />);
    await pass(299);
    const before = waiting();
    expect(before).toBe(1);
    await view.unmount();
    expect(waiting()).toBe(before - 1);
  });

  it('iOS: once per sentence: more rows say nothing, a new screen title is announced once more', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(<Changing />);
    await pass(300);
    expect(announce.mock.calls).toEqual([[LOADING, { queue: true }]]);
    await fireEvent.press(screen.getByRole('button', { name: MORE }));
    await pass(1000);
    expect(tiles()).toHaveLength(5);
    expect(announce.mock.calls).toEqual([[LOADING, { queue: true }]]);
    await fireEvent.press(screen.getByRole('button', { name: RENAME }));
    await pass(1000);
    expect(screen.getByLabelText('Loading Requests')).toBe(screen.getByTestId(ID));
    expect(announce.mock.calls).toEqual([
      [LOADING, { queue: true }],
      ['Loading Requests', { queue: true }],
    ]);
    await fireEvent.press(screen.getByRole('button', { name: RENAME }));
    await pass(1000);
    expect(announce.mock.calls).toHaveLength(2);
    expect(announcePlain.mock.calls).toEqual([]);
  });

  it('says nothing more when it leaves after it showed', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(<Answered />);
    await pass(300);
    expect(tiles()).toHaveLength(3);
    expect(announce.mock.calls).toEqual([[LOADING, { queue: true }]]);
    await fireEvent.press(screen.getByRole('button', { name: LOADED }));
    await pass(1000);
    expect(screen.queryByTestId(ID)).toBeNull();
    expect(tiles()).toEqual([]);
    expect(announce.mock.calls).toEqual([[LOADING, { queue: true }]]);
    expect(announcePlain.mock.calls).toEqual([]);
  });

  it('takes its sentence from the catalogue: the pseudo-locale names the screen whole', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(<Skeleton screen="Trips" rows={3} />, { pseudo: true });
    await pass(300);
    const pseudo = pseudoLocalize(SENTENCE).replace('{{screen}}', 'Trips');
    expect(pseudo).not.toBe(LOADING);
    expect(screen.getByLabelText(pseudo)).toBe(screen.getByTestId(ID));
    expect(announce.mock.calls).toEqual([[pseudo, { queue: true }]]);
  });
});

describe('Skeleton in the trip card’s shape (07 §5.11: "the card’s layout"; 05 M23)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const draw = async () => {
    await renderWithI18n(<Skeleton screen="Results" rows={2} layout="tripCard" />);
    await pass(300);
  };
  const all = (part: string) => screen.queryAllByTestId(`${ID}-${part}`, hidden);

  it('draws each card as its two times, the divider and the driver row, with no tile', async () => {
    await draw();
    expect(all('row')).toHaveLength(2);
    expect(all('times')).toHaveLength(2);
    expect(all('divider')).toHaveLength(2);
    expect(all('driver')).toHaveLength(2);
    expect(tiles()).toEqual([]);
    expect(visibleTexts()).toEqual([]);
  });

  it('has the driver’s round avatar at the card’s size, and every shape hidden', async () => {
    await draw();
    const [avatar] = all('avatar');
    expect(avatar).toHaveStyle({
      width: tokens.size.avatarMd,
      height: tokens.size.avatarMd,
      borderRadius: tokens.radius.full,
    });
    for (const shape of [...all('avatar'), ...bars()]) {
      expect(isHiddenFromAccessibility(shape)).toBe(true);
    }
    expect(screen.getByLabelText('Loading Results')).toBeOnTheScreen();
  });

  it('spaces the cards as the results do, and ends the driver row with the chevron', async () => {
    await draw();
    expect(screen.getByTestId(`${ID}-cards`, hidden)).toHaveStyle({ gap: tokens.space['3'] });
    expect(all('chevron')).toHaveLength(2);
  });

  it('has one line in place of the two times for a ride from the campus', async () => {
    await renderWithI18n(<Skeleton screen="Results" rows={1} layout="tripCardLeaves" />);
    await pass(300);
    expect(all('times')).toHaveLength(1);
    expect(bars()).toHaveLength(3); // the departure, the name, the seats chip
  });
});
