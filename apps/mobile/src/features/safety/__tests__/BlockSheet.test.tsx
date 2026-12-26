// M63, Block (05 M63; a11y-annotations M63 "title, line, Block (destructive), Cancel"; S11-Safety F7):
// "Block <full name>?", what blocking does, the shared upcoming trips that will be cancelled with no penalty,
// then Block (destructive) and Cancel. The blocked member is never told: nothing here hints at telling them.
import { fireEvent, screen } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { cousjTheme } from '../../../theme/theme';
import { BlockSheet, type BlockSheetProps } from '../index';

const NAME = 'Karim Haddad';
// 2026-10-05T04:25:00Z is Mon 5 Oct, 07:25 in Beirut (UTC+3 until 25 Oct).
const MONDAY = { tripId: 'trip-1', departureAt: '2026-10-05T04:25:00Z', label: 'To CST' };
const TUESDAY = { tripId: 'trip-2', departureAt: '2026-10-06T14:10:00Z', label: 'From CST' };

function props(rest: Partial<BlockSheetProps> = {}): BlockSheetProps {
  return {
    personName: NAME,
    effects: [],
    effectsStatus: 'ready',
    onConfirm: jest.fn(),
    onClose: jest.fn(),
    ...rest,
  };
}
const block = () => screen.getByRole('button', { name: 'Block' });
const cancel = () => screen.getByRole('button', { name: 'Cancel' });
const INTRO = 'Your shared upcoming trips will be cancelled with no penalty for either of you:';

describe('BlockSheet (M63)', () => {
  it('asks "Block <full name>?" as the header, then says what blocking does', async () => {
    await renderWithI18n(<BlockSheet {...props()} />);
    expect(screen.getByRole('header', { name: `Block ${NAME}?` })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: `Block ${NAME}?` })).toHaveProp(
      'testID',
      'sheet-title',
    );
    expect(
      screen.getByText("You won't see each other's trips, requests or messages."),
    ).toBeOnTheScreen();
  });

  it('with no shared trip, says nothing about cancelling', async () => {
    await renderWithI18n(<BlockSheet {...props()} />);
    expect(screen.queryByText(INTRO)).toBeNull();
    expect(screen.queryByText(/cancelled/u)).toBeNull();
  });

  it('lists each shared trip by its Beirut day and time under the no-penalty line', async () => {
    await renderWithI18n(<BlockSheet {...props({ effects: [MONDAY, TUESDAY] })} />);
    expect(screen.getByText(INTRO)).toBeOnTheScreen();
    expect(screen.getByText('Mon 5 Oct 07:25 · To CST')).toBeOnTheScreen();
    expect(screen.getByText('Tue 6 Oct 17:10 · From CST')).toBeOnTheScreen();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('Block is the destructive action, Cancel the way out; both are 48 dp or more', async () => {
    const p = props();
    await renderWithI18n(<BlockSheet {...p} />);
    expect(block()).toBeEnabled();
    expectTouchTarget(block());
    expectTouchTarget(cancel());
    // The Surface that paints the button is the parent of its pressable.
    expect(block().parent).toHaveStyle({
      backgroundColor: cousjTheme.colors.error,
    });
    await fireEvent.press(block());
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
    await fireEvent.press(cancel());
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('reads in the order title, line, trips, Block, Cancel', async () => {
    await renderWithI18n(<BlockSheet {...props({ effects: [MONDAY] })} />);
    expect(visibleTexts()).toEqual([
      `Block ${NAME}?`,
      "You won't see each other's trips, requests or messages.",
      INTRO,
      'Mon 5 Oct 07:25 · To CST',
      'Block',
      'Cancel',
    ]);
  });

  it('loading the trips: says so, and Block waits until they are known', async () => {
    const p = props({ effectsStatus: 'loading' });
    await renderWithI18n(<BlockSheet {...p} />);
    expect(screen.getByText('Checking your shared trips.')).toBeOnTheScreen();
    expect(block()).toBeDisabled();
    await fireEvent.press(block());
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(cancel()).toBeEnabled();
  });

  it('the trips failed to load: an error strip with Try again, and Block waits', async () => {
    const onRetryEffects = jest.fn();
    const p = props({ effectsStatus: 'error', onRetryEffects });
    await renderWithI18n(<BlockSheet {...p} />);
    expect(block()).toBeDisabled();
    await fireEvent.press(
      screen.getByRole('button', { name: /Couldn't check your shared trips.*Try again/u }),
    );
    expect(onRetryEffects).toHaveBeenCalledTimes(1);
  });

  it('the trips failed and nothing can retry: the strip is plain text', async () => {
    await renderWithI18n(<BlockSheet {...props({ effectsStatus: 'error' })} />);
    expect(screen.getByText("Couldn't check your shared trips.")).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Try again/u })).toBeNull();
  });

  it('blocking: Block is busy, Cancel is disabled, a second press does nothing', async () => {
    const p = props({ status: 'blocking' });
    await renderWithI18n(<BlockSheet {...p} />);
    expect(block()).toBeBusy();
    expect(block()).toBeDisabled();
    expect(cancel()).toBeDisabled();
    await fireEvent.press(block());
    expect(p.onConfirm).not.toHaveBeenCalled();
  });

  it('error: a red strip names the member, and Block can be pressed again', async () => {
    const p = props({ status: 'error' });
    await renderWithI18n(<BlockSheet {...p} />);
    expect(screen.getByText(`Couldn't block ${NAME}. Try again.`)).toBeOnTheScreen();
    expect(block()).toBeEnabled();
    await fireEvent.press(block());
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('never hints that the member is told, and never says "student"', async () => {
    await renderWithI18n(<BlockSheet {...props({ effects: [MONDAY], status: 'error' })} />);
    const text = visibleTexts().join(' ');
    expect(text).not.toMatch(/notif|told|inform|let .* know|student/iu);
  });
});

describe('offline (05 §4.1, S-OFF)', () => {
  beforeEach(() => setConnection({ offline: true }));
  afterEach(() => resetConnection());

  it('greys Block, keeps Cancel, and says why', async () => {
    await renderWithI18n(<BlockSheet {...props()} />);
    expect(block()).toBeDisabled();
    expect(cancel()).not.toBeDisabled();
    expect(screen.getByText('This needs an internet connection.')).toBeOnTheScreen();
  });
});
