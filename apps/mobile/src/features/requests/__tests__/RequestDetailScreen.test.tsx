// M29, a request or an invite to answer (05 M29 as amended by S0-108, S0-109; the S8-Accept board; 03 §4.5):
// who asks and what, the day and campus, the stop and what it changes (a request on my trip) or the pickup
// (an invite to me), the late risk as a red line, the note as a quote; Decline (outlined) beside Accept
// (filled, a little wider); a late risk asks "Accept anyway?" first and sends ack_late_risk true. A pure
// screen fed by typed props: no server call. Fictitious personas only.
import { tokens } from '@cousj/design-tokens';
import { act, fireEvent, isHiddenFromAccessibility, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, Platform, Pressable } from 'react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { RequestDetailScreen, type RequestDetail, type RequestDetailScreenProps } from '..';

const { sys } = tokens.color;
const THIN = String.fromCharCode(0x2009);
const JOINER = String.fromCharCode(0x2060);
const NBSP = String.fromCharCode(0xa0);
const hidden = { includeHiddenElements: true } as const;
/** A control of the caller, outside the screen. */
const ANSWERED = 'The answer came';
const toCst = { departureAt: '2026-10-12T04:20:00Z', campusCode: 'CST', campus: 'CST Mar Roukoz' };

const MAYA: RequestDetail = {
  kind: 'request',
  id: 'req-1',
  otherMember: { name: 'Maya Khoury', verified: true },
  trip: { ...toCst, direction: 'to_campus' },
  stopLabel: 'Jal el Dib, by the bus stop',
  extraMinutes: 3,
  campusEtaAt: '2026-10-12T04:55:00Z',
  promiseAt: '2026-10-12T04:55:00Z',
  note: "I'll wait at the bus stop.",
};
const NOUR: RequestDetail = {
  kind: 'request',
  id: 'req-2',
  otherMember: { name: 'Nour Saliba', verified: false },
  trip: { ...toCst, direction: 'to_campus' },
  stopLabel: 'Jal el Dib, near the school',
  extraMinutes: 6,
  campusEtaAt: '2026-10-12T04:58:00Z',
  promiseAt: '2026-10-12T04:55:00Z',
  lateMinutes: 3,
};
const KARIM: RequestDetail = {
  kind: 'invite',
  id: 'inv-1',
  otherMember: { name: 'Karim Haddad', verified: true },
  trip: { ...toCst, direction: 'to_campus' },
  pickupFrom: '2026-10-12T04:39:00Z',
  pickupTo: '2026-10-12T04:43:00Z',
  arrivesBy: '2026-10-12T04:55:00Z',
};

function props(detail: RequestDetail, busy?: 'accept' | 'decline'): RequestDetailScreenProps {
  return { detail, busy, onAccept: jest.fn(), onDecline: jest.fn() };
}
const words = () => visibleTexts().filter((text) => !/^\p{Co}+$/u.test(text));
const button = (name: string) => screen.getByRole('button', { name });

describe('M29: a request on my trip (05 M29, S0-108)', () => {
  it('reads who asks, the day and campus, the stop, what it changes and the note, in that order', async () => {
    await renderWithI18n(<RequestDetailScreen {...props(MAYA)} />);
    expect(
      screen.getByRole('header', { name: 'Maya Khoury, Verified, asks for a seat' }),
    ).toBeOnTheScreen();
    expect(words()).toEqual([
      'MK',
      `Maya Khoury${NBSP}`, // the no-break space that keeps the check with the name
      'asks for a seat',
      'Mon 12 Oct · to CST',
      'Jal el Dib, by the bus stop',
      'Adds 3 min · at CST 07:55, your promise 07:55',
      '"I\'ll wait at the bus stop."',
      'Decline',
      'Accept',
    ]);
  });

  it('shows markup in the note as plain text (PT-XSS-01)', async () => {
    const note = '<b>hi</b> [tap](https://example.test) <script>alert(1)</script>';
    await renderWithI18n(<RequestDetailScreen {...props({ ...MAYA, note })} />);
    expect(words()).toContain(`"${note}"`);
    expect(screen.queryByRole('link')).toBeNull();
  });

  // The header is one whole sentence per variant (05 §13.2; a11y-annotations §0 and its M13 sentence,
  // "Maya Khoury, Verified, asks for a seat"): "Verified" is read right after the name (07 §9.2).
  it('shows the check after a verified name, and no check or "Verified" for a member without it', async () => {
    await renderWithI18n(<RequestDetailScreen {...props(MAYA)} />);
    // The check is the one icon glyph (a private-use character) after the name.
    expect(screen.getByText(/^Maya Khoury/, hidden)).toHaveTextContent(/^Maya Khoury\s\p{Co}$/u);
    expect(
      screen.getByRole('header', { name: 'Maya Khoury, Verified, asks for a seat' }),
    ).toBeOnTheScreen();
    await renderWithI18n(<RequestDetailScreen {...props(NOUR)} />);
    expect(screen.getByRole('header', { name: 'Nour Saliba asks for a seat' })).toBeOnTheScreen();
    expect(screen.getByText(/^Nour Saliba/, hidden)).toHaveTextContent('Nour Saliba', {
      exact: true,
    });
    expect(screen.queryByLabelText(/Verified/, hidden)).toBeNull();
    expect(screen.queryByText(/Verified/, hidden)).toBeNull();
  });

  it('shows a stop that breaks the promise as a red line with the clock, the arrival as an estimate', async () => {
    await renderWithI18n(<RequestDetailScreen {...props(NOUR)} />);
    expect(screen.getByText('Adds 6 min · at CST about 07:58')).toBeOnTheScreen();
    expect(screen.getByText('3 min after your promise (07:55)')).toHaveStyle({ color: sys.error });
    expect(screen.getByTestId('request-detail-late-icon', hidden)).toBeOnTheScreen();
  });

  it('draws no late line when the promise holds', async () => {
    await renderWithI18n(<RequestDetailScreen {...props(MAYA)} />);
    expect(screen.queryByText(/after your promise/)).toBeNull();
    expect(screen.queryByTestId('request-detail-late-icon', hidden)).toBeNull();
  });

  it('from a campus: the day line says "from", and no effect line (its sentence is not written)', async () => {
    await renderWithI18n(
      <RequestDetailScreen
        {...props({ ...MAYA, trip: { ...MAYA.trip, direction: 'from_campus' } })}
      />,
    );
    expect(screen.getByText('Mon 12 Oct · from CST')).toBeOnTheScreen();
    expect(screen.queryByText(/Adds/)).toBeNull();
  });

  it('from a campus there is no promise: no late line, and Accept answers at once', async () => {
    const p = props({ ...NOUR, trip: { ...NOUR.trip, direction: 'from_campus' } });
    await renderWithI18n(<RequestDetailScreen {...p} />);
    expect(screen.queryByText(/after your promise/)).toBeNull();
    expect(screen.queryByTestId('request-detail-late-icon', hidden)).toBeNull();
    await fireEvent.press(button('Accept'));
    expect(p.onAccept).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('header', { name: 'Accept anyway?' })).toBeNull();
  });
});

describe('M29: an invite to me', () => {
  it('reads who invites, the day and the pickup range, read "between"', async () => {
    await renderWithI18n(<RequestDetailScreen {...props(KARIM)} />);
    expect(
      screen.getByRole('header', { name: 'Karim Haddad, Verified, invites you' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(`Pickup 07:39${THIN}${JOINER}–${THIN}${JOINER}07:43 · arrives by 07:55`),
    ).toHaveProp('accessibilityLabel', 'Pickup between 07:39 and 07:43, arrives by 07:55');
    expect(screen.queryByText(/Adds/)).toBeNull();
    await renderWithI18n(
      <RequestDetailScreen
        {...props({ ...KARIM, otherMember: { name: 'Karim Haddad', verified: false } })}
      />,
    );
    expect(screen.getByRole('header', { name: 'Karim Haddad invites you' })).toBeOnTheScreen();
  });

  it('from a campus: when the trip leaves the campus', async () => {
    await renderWithI18n(
      <RequestDetailScreen
        {...props({
          ...KARIM,
          trip: { ...KARIM.trip, departureAt: '2026-10-12T14:30:00Z', direction: 'from_campus' },
        })}
      />,
    );
    expect(screen.getByText('Leaves CST 17:30')).toHaveProp(
      'accessibilityLabel',
      'Leaves CST Mar Roukoz at 17:30',
    );
  });
});

describe('M29: the bar, Decline beside Accept', () => {
  it('declines at once, with no reason asked', async () => {
    const p = props(MAYA);
    await renderWithI18n(<RequestDetailScreen {...p} />);
    expectTouchTarget(button('Decline'));
    expectTouchTarget(button('Accept'));
    await fireEvent.press(button('Decline'));
    expect(p.onDecline).toHaveBeenCalledTimes(1);
    expect(p.onAccept).not.toHaveBeenCalled();
  });

  it('accepts at once when the promise holds, without the late risk acknowledged', async () => {
    const p = props(MAYA);
    await renderWithI18n(<RequestDetailScreen {...p} />);
    await fireEvent.press(button('Accept'));
    expect(p.onAccept).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('header', { name: 'Accept anyway?' })).toBeNull();
  });

  it('a late risk asks "Accept anyway?" first; confirming acknowledges it', async () => {
    const p = props(NOUR);
    await renderWithI18n(<RequestDetailScreen {...p} />);
    await fireEvent.press(button('Accept'));
    expect(p.onAccept).not.toHaveBeenCalled();
    expect(screen.getByRole('header', { name: 'Accept anyway?' })).toBeOnTheScreen();
    expect(
      screen.getByText(
        "With Nour Saliba's stop you'd reach CST Mar Roukoz at about 07:58, 3 min after your promise (07:55). The late-arrival rules still apply.",
      ),
    ).toBeOnTheScreen();
    // The screen behind is hidden from the reader while the sheet is open (a11y-annotations P9).
    expect(isHiddenFromAccessibility(screen.getByText('Jal el Dib, near the school', hidden))).toBe(
      true,
    );
    await fireEvent.press(button('Accept anyway'));
    expect(p.onAccept).toHaveBeenCalledWith(true);
  });

  it('Cancel on the sheet keeps the request unanswered', async () => {
    const p = props(NOUR);
    await renderWithI18n(<RequestDetailScreen {...p} />);
    await fireEvent.press(button('Accept'));
    await fireEvent.press(button('Cancel'));
    expect(p.onAccept).not.toHaveBeenCalled();
    expect(screen.queryByRole('header', { name: 'Accept anyway?' })).toBeNull();
    expect(button('Accept')).toBeOnTheScreen();
  });

  it('while an answer is sent: that button is busy and the other disabled', async () => {
    await renderWithI18n(<RequestDetailScreen {...props(MAYA, 'accept')} />);
    expect(button('Accept')).toBeBusy();
    expect(button('Decline')).toBeDisabled();
    await renderWithI18n(<RequestDetailScreen {...props(MAYA, 'decline')} />);
    expect(button('Decline')).toBeBusy();
    expect(button('Accept')).toBeDisabled();
  });

  it('keeps the sheet open and busy while the accept runs, and closes it when the answer came', async () => {
    // The caller sets busy while its call runs and clears it when the answer came.
    function Host() {
      const [busy, setBusy] = useState<'accept' | undefined>();
      return (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ANSWERED}
            onPress={() => setBusy(undefined)}
          />
          <RequestDetailScreen
            detail={NOUR}
            busy={busy}
            onAccept={() => setBusy('accept')}
            onDecline={jest.fn()}
          />
        </>
      );
    }
    await renderWithI18n(<Host />);
    await fireEvent.press(button('Accept'));
    await fireEvent.press(button('Accept anyway'));
    expect(button('Accept anyway')).toBeBusy();
    expect(button('Cancel')).toBeDisabled();
    await fireEvent.press(button(ANSWERED));
    expect(screen.queryByRole('header', { name: 'Accept anyway?' })).toBeNull();
  });
});

describe('RequestDetailScreen: the name opens the person card (05 M29, DS-04, DS-10)', () => {
  it('pressing the name calls onOpenPerson, and the button says it opens the card', async () => {
    const onOpenPerson = jest.fn();
    await renderWithI18n(<RequestDetailScreen {...props(MAYA)} onOpenPerson={onOpenPerson} />);
    const name = screen.getByRole('button', { name: 'Maya Khoury, Verified, asks for a seat' });
    expect(name).toHaveProp('accessibilityHint', 'Opens the person card');
    await fireEvent.press(name);
    expect(onOpenPerson).toHaveBeenCalledTimes(1);
  });

  it('an invite opens the card too, and a screen with no handler has no hint', async () => {
    const onOpenPerson = jest.fn();
    const { unmount } = await renderWithI18n(
      <RequestDetailScreen {...props(KARIM)} onOpenPerson={onOpenPerson} />,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Karim Haddad, Verified, invites you' }),
    );
    expect(onOpenPerson).toHaveBeenCalledTimes(1);
    await unmount();
    await renderWithI18n(<RequestDetailScreen {...props(KARIM)} />);
    expect(
      screen.getByRole('header', { name: 'Karim Haddad, Verified, invites you' }),
    ).not.toHaveProp('accessibilityHint');
  });
});

describe('offline (05 §4.1, S-OFF)', () => {
  afterEach(() => resetConnection());

  it('greys both answers and says why', async () => {
    setConnection({ offline: true });
    await renderWithI18n(<RequestDetailScreen {...props(MAYA)} />);
    expect(button('Accept')).toBeDisabled();
    expect(button('Decline')).toBeDisabled();
    expect(screen.getByText('This needs an internet connection.')).toBeOnTheScreen();
  });

  it('greys « Accept anyway » when the network goes with the sheet open', async () => {
    const p = props(NOUR);
    await renderWithI18n(<RequestDetailScreen {...p} />);
    await fireEvent.press(button('Accept'));
    await act(() => setConnection({ offline: true }));
    expect(button('Accept anyway')).toBeDisabled();
    expect(button('Cancel')).not.toBeDisabled();
    await fireEvent.press(button('Accept anyway'));
    expect(p.onAccept).not.toHaveBeenCalled();
  });

  it('says nothing and answers while online', async () => {
    await renderWithI18n(<RequestDetailScreen {...props(MAYA)} />);
    expect(button('Accept')).not.toBeDisabled();
    expect(screen.queryByText('This needs an internet connection.')).not.toBeOnTheScreen();
  });
});

describe('M29: what appears without a tap is said on iOS too (05 §14 4.1.3)', () => {
  const said: string[] = [];
  beforeEach(() => {
    said.length = 0;
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((words) => void said.push(words));
  });
  afterEach(() => jest.restoreAllMocks());

  it('says that the trip changed', async () => {
    await renderWithI18n(<RequestDetailScreen {...props(MAYA)} stale />);
    expect(said).toContain('This trip changed while you were looking. Here is the latest version.');
  });

  it('says why Accept was refused', async () => {
    await renderWithI18n(
      <RequestDetailScreen {...props(MAYA)} acceptError={{ code: 'rate_limited', params: {} }} />,
    );
    expect(said).toHaveLength(1);
  });

  it('says why the quote failed', async () => {
    const { id, otherMember, trip, stopLabel } = MAYA;
    await renderWithI18n(
      <RequestDetailScreen
        detail={{
          kind: 'request',
          id,
          otherMember,
          trip,
          stopLabel,
          promiseAt: '2026-10-12T04:55:00Z',
          pending: { status: 'error', error: { code: 'rate_limited', params: {} } },
        }}
        onAccept={jest.fn()}
        onDecline={jest.fn()}
      />,
    );
    expect(said).toHaveLength(1);
  });
});

// B76 (X4; 05 M29 "X4 reliability").
describe('RequestDetailScreen: reliability', () => {
  it("shows the other member's three counts when the read carries them, and none otherwise", async () => {
    const reliability = { lateCancellations: 0, noShows: 2, lateArrivals: 1 };
    const rated = { ...MAYA, otherMember: { ...MAYA.otherMember, reliability } };
    await renderWithI18n(<RequestDetailScreen {...props(rated)} />);
    expect(screen.getByText('2 no-shows')).toBeOnTheScreen();
    expect(screen.getByText('1 late arrival')).toBeOnTheScreen();
  });

  it('shows none without them', async () => {
    await renderWithI18n(<RequestDetailScreen {...props(MAYA)} />);
    expect(screen.queryByText(/no-shows/u)).toBeNull();
  });
});

it('sets the date line close under the name line (M29)', async () => {
  await renderWithI18n(<RequestDetailScreen {...props(MAYA)} onOpenPerson={jest.fn()} />);
  expect(screen.getByRole('button', { name: /Maya Khoury/ })).toHaveStyle({
    alignContent: 'flex-end',
    minHeight: 48,
  });
  expect(screen.getByTestId('request-detail-header')).toHaveStyle({ alignItems: 'flex-end' });
});

it('leads the stop and what it adds with the icons of the M29 board', async () => {
  const marks = [await glyphOf('request.stop'), await glyphOf('request.adds')];
  await renderWithI18n(<RequestDetailScreen {...props(MAYA)} />);
  for (const mark of marks) expect(screen.getByText(mark, hidden)).toBeOnTheScreen();
});
