// The Requests tab's cards (05 M13 as amended by S0-99, S0-107, S0-109; the S8-Requests boards): a To
// answer card is one button that opens M29; the Sent cards end in Withdraw or Remove my request in red
// text; a History card is one line; a late risk is a red line with the clock. Fed by typed props,
// fictitious personas only. Queried by role and name; 48 dp checked on the styles.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import {
  HistoryCard,
  SentCard,
  ToAnswerCard,
  type HistoryItem,
  type SentItem,
  type ToAnswerItem,
} from '..';

const { sys } = tokens.color;
const THIN = String.fromCharCode(0x2009); // the thin space around a range's dash (05 §4.3)
const JOINER = String.fromCharCode(0x2060); // the word joiner after it: no break at the dash (07 §8.4)
// The icon set is src/ui's alone (the UI rails), so an icon is found by its test id.
const hidden = { includeHiddenElements: true } as const;

const toCst = (departureAt: string) =>
  ({ departureAt, campusCode: 'CST', campus: 'CST Mar Roukoz', direction: 'to_campus' }) as const;
const fromCst = (departureAt: string) =>
  ({ ...toCst(departureAt), direction: 'from_campus' }) as const;
const MAYA: ToAnswerItem = {
  kind: 'request',
  id: 'req-1',
  otherMember: { name: 'Maya Khoury', verified: true },
  trip: toCst('2026-10-12T04:20:00Z'),
  extraMinutes: 3,
  campusEtaAt: '2026-10-12T04:55:00Z',
};
const ELIE: ToAnswerItem = {
  kind: 'request',
  id: 'req-2',
  otherMember: { name: 'Elie Nassar', verified: false },
  trip: toCst('2026-10-12T04:20:00Z'),
  extraMinutes: 6,
  campusEtaAt: '2026-10-12T04:58:00Z',
  lateRisk: { minutes: 3, promiseAt: '2026-10-12T04:55:00Z' },
};
const RITA: ToAnswerItem = {
  kind: 'invite',
  id: 'inv-1',
  otherMember: { name: 'Rita Saad', verified: false },
  trip: toCst('2026-10-13T04:30:00Z'),
  pickupFrom: '2026-10-13T04:44:00Z',
  pickupTo: '2026-10-13T04:48:00Z',
  arrivesBy: '2026-10-13T05:05:00Z',
};
const PIN: SentItem = {
  kind: 'rideRequest',
  id: 'pin-1',
  area: 'Jal el Dib',
  campus: 'CST Mar Roukoz',
  direction: 'to_campus',
  at: '2026-10-12T04:55:00Z',
};
const GEORGES: SentItem = {
  kind: 'request',
  id: 'req-9',
  otherMember: { name: 'Georges Abi Nader', verified: true },
  trip: toCst('2026-10-14T04:30:00Z'),
};
const KARIM: HistoryItem = {
  id: 'h-1',
  otherMember: { name: 'Karim Haddad', verified: true },
  outcome: 'acceptedByThem',
  at: '2026-10-09T05:00:00Z',
};

describe('ToAnswerCard (S0-107, S0-109)', () => {
  it('a request is one 48 dp button with every visible text in its name; it opens M29', async () => {
    const onOpen = jest.fn();
    await renderWithI18n(<ToAnswerCard item={MAYA} onOpen={onOpen} />);
    const card = screen.getByRole('button', {
      name: 'Maya Khoury, Verified, Asks for a seat, Monday 12 October, to CST, Adds 3 minutes, at CST about 07:55',
    });
    // Issue #212: the hint of the a11y annotations (M13), and the spoken day and "minutes" in the name.
    expect(card.props.accessibilityHint).toBe('Opens the request');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expectTouchTarget(card);
    await fireEvent.press(card);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('to-answer-req-1-chevron', hidden)).toBeTruthy();
    expect(screen.queryByRole('image', { name: 'Verified' })).toBeNull();
  });

  it('reads one minute in the singular, while the card shows "min" (issue #212)', async () => {
    await renderWithI18n(
      <ToAnswerCard
        item={{
          ...ELIE,
          extraMinutes: 1,
          lateRisk: { minutes: 1, promiseAt: '2026-10-12T04:55:00Z' },
        }}
        onOpen={jest.fn()}
      />,
    );
    expect(
      screen.getByRole('button', {
        name: 'Elie Nassar, Asks for a seat, Monday 12 October, to CST, Adds 1 minute, at CST about 07:58, 1 minute after your 07:55',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText('1 min after your 07:55')).toBeOnTheScreen();
  });

  it('from a campus: no effect line and no late line, which are to-campus only', async () => {
    await renderWithI18n(
      <ToAnswerCard item={{ ...ELIE, trip: fromCst('2026-10-12T14:30:00Z') }} onOpen={jest.fn()} />,
    );
    expect(
      screen.getByRole('button', {
        name: 'Elie Nassar, Asks for a seat, Monday 12 October, from CST',
      }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/Adds|after your/)).toBeNull();
    expect(screen.queryByTestId('to-answer-req-2-late-icon', hidden)).toBeNull();
  });

  it('to a campus with no effect yet (the list has none): the asked line only, no effect line', async () => {
    const listed: ToAnswerItem = {
      kind: 'request',
      id: 'req-1',
      otherMember: MAYA.otherMember,
      trip: MAYA.trip,
    };
    await renderWithI18n(<ToAnswerCard item={listed} onOpen={jest.fn()} />);
    expect(
      screen.getByRole('button', { name: /^Maya Khoury, Verified, Asks for a seat/ }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/Adds|after your/)).toBeNull();
  });

  it('an invite from a campus: "Leaves CST 17:30", read with the campus name, no pickup range', async () => {
    await renderWithI18n(
      <ToAnswerCard item={{ ...RITA, trip: fromCst('2026-10-13T14:30:00Z') }} onOpen={jest.fn()} />,
    );
    expect(screen.getByText('Leaves CST 17:30')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: 'Rita Saad, Invites you, Tuesday 13 October, from CST, Leaves CST Mar Roukoz at 17:30',
      }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/Pickup/)).toBeNull();
  });

  it('days and times are Beirut time; the full name, with the check only when verified', async () => {
    await renderWithI18n(
      <>
        <ToAnswerCard item={MAYA} onOpen={jest.fn()} />
        <ToAnswerCard item={ELIE} onOpen={jest.fn()} />
      </>,
    );
    expect(screen.getAllByText('Asks for a seat · Mon 12 Oct, to CST')).toHaveLength(2);
    expect(screen.getByText('Adds 3 min · at CST 07:55')).toBeOnTheScreen();
    // The check is the one icon glyph (a private-use character) after the name.
    expect(screen.getByText(/^Maya Khoury/)).toHaveTextContent(/^Maya Khoury\s\p{Co}$/u);
    expect(screen.getByText('Elie Nassar')).toHaveTextContent('Elie Nassar', { exact: true });
    expect(screen.queryAllByText(/\bNew\b|student|teacher|PSG/i)).toEqual([]);
  });

  it('a late risk: "about" in the effect and the red clock line, in the name too', async () => {
    await renderWithI18n(<ToAnswerCard item={ELIE} onOpen={jest.fn()} />);
    expect(screen.getByText('Adds 6 min · at CST about 07:58')).toBeOnTheScreen();
    expect(screen.getByText('3 min after your 07:55')).toHaveStyle({ color: sys.error });
    expect(screen.getByTestId('to-answer-req-2-late-icon', hidden)).toHaveStyle({
      color: sys.error,
    });
    expect(
      screen.getByRole('button', {
        name: 'Elie Nassar, Asks for a seat, Monday 12 October, to CST, Adds 6 minutes, at CST about 07:58, 3 minutes after your 07:55',
      }),
    ).toBeOnTheScreen();
  });

  it('an invite: the pickup range with thin spaces and joiners, read as "between"', async () => {
    const onOpen = jest.fn();
    await renderWithI18n(<ToAnswerCard item={RITA} onOpen={onOpen} />);
    expect(
      screen.getByText(`Pickup 07:44${THIN}${JOINER}–${THIN}${JOINER}07:48 · arrives by 08:05`),
    ).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Rita Saad, Invites you, Tuesday 13 October, to CST, Pickup between 07:44 and 07:48, arrives by 08:05',
      }),
    );
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe('SentCard and HistoryCard (S0-99, S0-107, S0-109)', () => {
  it('your ride request: the day, the trip, "Waiting for invites", Remove my request in red', async () => {
    const onAction = jest.fn();
    await renderWithI18n(<SentCard item={PIN} onAction={onAction} busy={false} />);
    expect(screen.getByText('Your ride request · Mon 12 Oct')).toBeOnTheScreen();
    expect(screen.getByText('Jal el Dib to CST Mar Roukoz, arrive by 07:55')).toBeOnTheScreen();
    expect(screen.getByText('Waiting for invites')).toBeOnTheScreen();
    const remove = screen.getByRole('button', { name: 'Remove my request' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expectTouchTarget(remove);
    expect(screen.getByText('Remove my request')).toHaveStyle({ color: sys.error });
    await fireEvent.press(remove);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('a sent request: the driver, "Your request", Pending, Withdraw in red', async () => {
    const onAction = jest.fn();
    await renderWithI18n(<SentCard item={GEORGES} onAction={onAction} busy={false} />);
    expect(screen.getByText(/^Georges Abi Nader/)).toHaveTextContent(
      /^Georges Abi Nader\s\p{Co}$/u,
    );
    expect(screen.getByText('Your request · Wed 14 Oct, to CST')).toBeOnTheScreen();
    expect(screen.getByText('Pending')).toBeOnTheScreen();
    // A nested Text is a span of the name on a phone, so the name carries the word in its own label;
    // the check itself is never read.
    expect(screen.getByLabelText('Georges Abi Nader, Verified')).toBeOnTheScreen();
    expect(screen.queryByRole('image', { name: 'Verified' })).toBeNull();
    expect(screen.getByText('Withdraw')).toHaveStyle({ color: sys.error });
    await fireEvent.press(screen.getByRole('button', { name: 'Withdraw' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('while its call runs, the action is busy, disabled and ignores a press', async () => {
    const onAction = jest.fn();
    await renderWithI18n(<SentCard item={GEORGES} onAction={onAction} busy />);
    const withdraw = screen.getByRole('button', { name: 'Withdraw' });
    expect(withdraw).toBeBusy();
    expect(withdraw).toBeDisabled();
    await fireEvent.press(withdraw);
    expect(onAction).not.toHaveBeenCalled();
  });

  it('History: one line each, "Accepted your request" only when they accepted mine', async () => {
    await renderWithI18n(
      <>
        <HistoryCard item={KARIM} />
        <HistoryCard
          item={{ ...KARIM, id: 'h-2', otherMember: { name: 'Jad Tannous', verified: false } }}
        />
        <HistoryCard item={{ ...KARIM, id: 'h-3', outcome: 'withdrawnAuto' }} />
        <HistoryCard item={{ ...KARIM, id: 'h-4', outcome: 'expired' }} />
      </>,
    );
    expect(screen.getAllByText('Accepted your request · Fri 9 Oct')).toHaveLength(2);
    expect(
      screen.getByText('Withdrawn automatically: another request was accepted'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Expired')).toBeOnTheScreen();
    expect(screen.queryAllByRole('button')).toEqual([]);
    // Karim's three names are read with "Verified"; Jad's is read alone.
    expect(screen.getAllByLabelText('Karim Haddad, Verified')).toHaveLength(3);
    expect(screen.getByLabelText('Jad Tannous')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/Jad Tannous, Verified/)).toBeNull();
    expect(screen.queryAllByRole('image', { name: 'Verified' })).toEqual([]);
  });
});

// Device (b33-requests-ui, 320 dp, font 2.0): Android never ends a line after a hyphen (React Native turns
// hyphenation off), so "Christophe-Antoine" was one word and broke inside it ("Christophe-A / ntoine") on
// the To answer and History cards. As TripCard (B30): the drawn name has a zero-width space after each
// hyphen (U+002D, U+2010), so a line may end there; the spoken name, the avatar and the labels keep the
// name as typed.
describe('a hyphenated name breaks after its hyphens, read as typed (device, 320 dp at 2.0)', () => {
  const ZWSP = String.fromCharCode(0x200b);
  const HYPHENED = 'Christophe-Antoine Abou-Jaoudé El Haddadine';
  const SHOWN = `Christophe-${ZWSP}Antoine Abou-${ZWSP}Jaoudé El Haddadine`;
  const drawnName = () => screen.getByText(/^Christophe-/);

  it('To answer: the drawn name breaks after each hyphen, the check after it; the button reads it typed', async () => {
    await renderWithI18n(
      <ToAnswerCard
        item={{ ...MAYA, otherMember: { name: HYPHENED, verified: true } }}
        onOpen={jest.fn()}
      />,
    );
    expect(drawnName()).toHaveTextContent(new RegExp(`^${SHOWN}\\s\\p{Co}$`, 'u'));
    expect(screen.getByLabelText(`${HYPHENED}, Verified`)).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: `${HYPHENED}, Verified, Asks for a seat, Monday 12 October, to CST, Adds 3 minutes, at CST about 07:55`,
      }),
    ).toBeOnTheScreen();
  });

  it('Sent and History: the same breaks, Verified or not, the label as typed', async () => {
    await renderWithI18n(
      <>
        <SentCard
          item={{ ...GEORGES, otherMember: { name: HYPHENED, verified: false } }}
          onAction={jest.fn()}
          busy={false}
        />
        <HistoryCard item={{ ...KARIM, otherMember: { name: HYPHENED, verified: true } }} />
      </>,
    );
    const [sent, history] = screen.getAllByText(/^Christophe-/);
    expect(sent).toHaveTextContent(SHOWN, { exact: true });
    expect(history).toHaveTextContent(new RegExp(`^${SHOWN}\\s\\p{Co}$`, 'u'));
    expect(screen.getByLabelText(HYPHENED)).toBeOnTheScreen();
    expect(screen.getByLabelText(`${HYPHENED}, Verified`)).toBeOnTheScreen();
  });

  // U+2010 (HYPHEN), the typographic hyphen a pasted or autocorrected name may carry, breaks the same way.
  it('a U+2010 hyphen breaks the same way, read as typed', async () => {
    const HYPHEN = String.fromCharCode(0x2010);
    const typed = `Jean${HYPHEN}Paul Abi Nader`;
    await renderWithI18n(
      <HistoryCard item={{ ...KARIM, otherMember: { name: typed, verified: false } }} />,
    );
    expect(screen.getByText(/^Jean/)).toHaveTextContent(`Jean${HYPHEN}${ZWSP}Paul Abi Nader`, {
      exact: true,
    });
    expect(screen.getByLabelText(typed)).toBeOnTheScreen();
  });
});

// Review B33-REQ-1 (device, 320 dp at 2.0): with the avatar beside it the name's column was 567 px (168 dp),
// and "Haddadine", the no-break space and the check are one unit that may not break (07 §5.5 keeps the check
// with the last word) and is about 584 px wide, so Android broke inside the word ("Jaoudé El H / addadine
// ✓"). As TripCard (B30; the Foundations-Type board at AX2, Android 200 % and AX5): from a text size of 1.6
// the avatar stacks above the name, which then has the card's whole width (on To answer, less the chevron,
// which stays at the end). A text size, so every card of a list keeps the same layout.
describe('at the large text sizes the avatar stacks above the name (device, 320 dp at 2.0)', () => {
  afterEach(() => jest.restoreAllMocks());
  const LONG = { name: 'Christophe-Antoine Abou Jaoudé El Haddadine', verified: true };
  const atScale = (fontScale: number) => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 320, height: 640, scale: 2, fontScale });
  };
  interface Host {
    type: unknown;
    parent: Host | null;
  }
  // The View that holds the name and the card's other lines, and the row around it with the avatar.
  const lines = () => {
    let host = screen.getByText(/^Christophe-/).parent as Host | null;
    while (host !== null && host.type !== 'View') host = host.parent;
    if (host === null) throw new Error('no View around the name');
    return host;
  };
  const row = () => {
    const parent = lines().parent;
    if (parent === null) throw new Error('no row around the name');
    return parent;
  };
  const cards = {
    'To answer': () => <ToAnswerCard item={{ ...MAYA, otherMember: LONG }} onOpen={jest.fn()} />,
    Sent: () => (
      <SentCard item={{ ...GEORGES, otherMember: LONG }} onAction={jest.fn()} busy={false} />
    ),
    History: () => <HistoryCard item={{ ...KARIM, otherMember: LONG }} />,
  };
  const each = (scales: number[]) =>
    Object.keys(cards).flatMap((card) =>
      scales.map((scale) => [card as keyof typeof cards, scale] as const),
    );

  it.each(each([1.6, 2]))(
    '%s at %s× text: the avatar, then the name on the whole width',
    async (card, scale) => {
      atScale(scale);
      await renderWithI18n(cards[card]());
      expect(row()).toHaveStyle({ flexDirection: 'column', alignItems: 'flex-start' });
      expect(lines()).toHaveStyle({ alignSelf: 'stretch' });
      expect(lines()).not.toHaveStyle({ flex: 1 });
      expect(screen.getByLabelText(`${LONG.name}, Verified`)).toBeOnTheScreen();
    },
  );

  it('To answer at 2× text: the chevron stays at the end, beside the stacked block', async () => {
    atScale(2);
    await renderWithI18n(cards['To answer']());
    const outer = row().parent;
    expect(outer).toHaveStyle({ flexDirection: 'row', alignItems: 'center' });
    expect(row()).toHaveStyle({ flex: 1 });
    expect(screen.getByTestId('to-answer-req-1-chevron', hidden)).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: `${LONG.name}, Verified, Asks for a seat, Monday 12 October, to CST, Adds 3 minutes, at CST about 07:55`,
      }),
    ).toBeOnTheScreen();
  });

  it.each(each([1, 1.5]))('%s at %s× text: one row, as before', async (card, scale) => {
    atScale(scale);
    await renderWithI18n(cards[card]());
    expect(row()).toHaveStyle({ flexDirection: 'row', alignItems: 'flex-start' });
    expect(lines()).toHaveStyle({ flex: 1 });
  });
});

describe('the cards: every visible string is a key (05 §13.2 pseudo-locale)', () => {
  it('shows no text outside the catalogue but the names it is given and their initials', async () => {
    await renderWithI18n(
      <>
        <ToAnswerCard item={ELIE} onOpen={jest.fn()} />
        <ToAnswerCard item={RITA} onOpen={jest.fn()} />
        <SentCard item={PIN} onAction={jest.fn()} busy={false} />
        <SentCard item={GEORGES} onAction={jest.fn()} busy={false} />
        <HistoryCard item={KARIM} />
      </>,
      { pseudo: true },
    );
    const words = visibleTexts().filter((text) => !/^\p{Co}*$/u.test(text));
    expect(words.length).toBeGreaterThan(10);
    const given = /^(Elie Nassar|Rita Saad|Georges Abi Nader|Karim Haddad)\s?$/;
    const initials = /^(EN|RS|GN|KH)$/; // the avatars' (07 §5.13)
    expect(
      words.filter((text) => !text.startsWith('[') && !given.test(text) && !initials.test(text)),
    ).toEqual([]);
  });
});

// B76 (X4; 05 M13 "X4 reliability"; 07 §12.2 ReliabilityCounts).
describe('ToAnswerCard: reliability', () => {
  const reliability = { lateCancellations: 1, noShows: 0, lateArrivals: 0 };
  const rated = { ...MAYA, otherMember: { ...MAYA.otherMember, reliability } };

  it("shows the three counts and says them in the row's name", async () => {
    await renderWithI18n(<ToAnswerCard item={rated} onOpen={jest.fn()} />);
    expect(screen.getByText('1 late cancellation')).toBeOnTheScreen();
    expect(screen.getByText('0 no-shows')).toBeOnTheScreen();
    expect(screen.getByText('0 late arrivals')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: /1 late cancellation, 0 no-shows, 0 late arrivals/u }),
    ).toBeOnTheScreen();
  });

  it('shows none without them', async () => {
    await renderWithI18n(<ToAnswerCard item={MAYA} onOpen={jest.fn()} />);
    expect(screen.queryByText(/no-shows/u)).toBeNull();
  });
});

it('sets a request card’s avatar at the top, beside the name (M13)', async () => {
  await renderWithI18n(<SentCard item={GEORGES} onAction={jest.fn()} busy={false} />);
  expect(screen.getByTestId('requests.member')).toHaveStyle({ alignItems: 'flex-start' });
});
