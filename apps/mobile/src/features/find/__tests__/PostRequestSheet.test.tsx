// M24, "Post my request": the short sheet over the results (05 M24, S0-96, S0-99, S0-160; B32 part 2): the title, the
// trip (the pickup point and the campus, the day and "arrive by"), the optional note (200 characters, trimmed), no
// privacy line and no expiry line, and "Post my request" with its busy and error states. Typed props, no server.
import { fireEvent, screen } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { PostRequestSheet, type PostRequestSheetProps } from '../screens/PostRequestSheet';

const SAT = new Date('2026-12-26T09:00:00Z'); // Sat 26 Dec, 11:00 in Beirut

const sheet = (over: Partial<PostRequestSheetProps> = {}) => (
  <PostRequestSheet
    place="Jal el Dib, main road"
    campus={{ shortName: 'CST Mar Roukoz' }}
    direction="to_campus"
    at={new Date('2026-12-28T05:55:00Z')}
    now={SAT}
    onSubmit={jest.fn()}
    {...over}
  />
);
/** The summary card's texts, in the order a screen reader meets them. */
const expectEnds = (wanted: string[]) =>
  expect(visibleTexts().filter((text) => wanted.includes(text))).toEqual(wanted);
const submit = () => screen.getByRole('button', { name: 'Post my request' });

describe('PostRequestSheet (05 M24)', () => {
  it('opens with its title as a header and the trip: the point to the campus, the day and arrive by', async () => {
    await renderWithI18n(sheet());
    expect(screen.getByRole('header', { name: 'Post my request' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Post my request' })).toHaveProp(
      'testID',
      'sheet-title',
    );
    expectEnds(['From · pickup point', 'Jal el Dib, main road', 'To · campus', 'CST Mar Roukoz']);
    expect(screen.getByText('Mon 28 Dec · arrive by 07:55')).toBeOnTheScreen();
  });

  it('reads the day in full for the screen reader, and says Today and Tomorrow by the Beirut calendar', async () => {
    await renderWithI18n(sheet());
    expect(screen.getByText('Mon 28 Dec · arrive by 07:55')).toHaveProp(
      'accessibilityLabel',
      'Monday 28 December, arrive by 07:55',
    );
    await renderWithI18n(sheet({ at: new Date('2026-12-26T14:00:00Z') }));
    expect(screen.getByText('Today · arrive by 16:00')).toBeOnTheScreen();
    await renderWithI18n(sheet({ at: new Date('2026-12-27T14:00:00Z') }));
    expect(screen.getByText('Tomorrow · arrive by 16:00')).toBeOnTheScreen();
  });

  it('from a campus the trip reads from the campus to the point, leave at', async () => {
    await renderWithI18n(sheet({ direction: 'from_campus' }));
    expectEnds(['From · campus', 'CST Mar Roukoz', 'To · drop-off point', 'Jal el Dib, main road']);
    expect(screen.getByText('Mon 28 Dec · leave at 07:55')).toBeOnTheScreen();
  });

  it('shows no privacy line and no "shown until" line (the student: keep it short)', async () => {
    await renderWithI18n(sheet());
    expect(screen.queryByText(/shown to drivers/i)).toBeNull();
    expect(screen.queryByText(/until/i)).toBeNull();
  });

  it('posts the note trimmed, and an empty one when none was written', async () => {
    const onSubmit = jest.fn();
    await renderWithI18n(sheet({ onSubmit }));
    await fireEvent.press(submit());
    expect(onSubmit).toHaveBeenLastCalledWith({ note: '' });
    await fireEvent.changeText(
      screen.getByLabelText('Note to drivers (optional)'),
      '  By the pharmacy.  ',
    );
    await fireEvent.press(submit());
    expect(onSubmit).toHaveBeenLastCalledWith({ note: 'By the pharmacy.' });
  });

  it('keeps the note to 200 characters', async () => {
    const onSubmit = jest.fn();
    await renderWithI18n(sheet({ onSubmit }));
    await fireEvent.changeText(
      screen.getByLabelText('Note to drivers (optional)'),
      'x'.repeat(250),
    );
    await fireEvent.press(submit());
    expect((onSubmit.mock.calls[0] as [{ note: string }])[0].note).toHaveLength(200);
  });

  it('shows the busy state, and a failed post shows its message above the button', async () => {
    await renderWithI18n(sheet({ submitting: true }));
    expect(submit()).toBeDisabled();
    await renderWithI18n(sheet({ error: 'The time to do this has passed.' }));
    expect(screen.getByText('The time to do this has passed.')).toBeOnTheScreen();
  });
});

it('has a visible Close, so no drag is needed to leave (05 M24; a11y P9, G8)', async () => {
  const onClose = jest.fn();
  await renderWithI18n(sheet({ onClose }));
  await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('holds Close while the request is being sent (05 M24)', async () => {
  await renderWithI18n(sheet({ onClose: jest.fn(), submitting: true }));
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
});

describe('offline (05 §4.1, S-OFF)', () => {
  beforeEach(() => setConnection({ offline: true }));
  afterEach(() => resetConnection());

  it('greys posting and says why', async () => {
    await renderWithI18n(sheet());
    expect(submit()).toBeDisabled();
    expect(screen.getByText('This needs an internet connection.')).toBeOnTheScreen();
  });
});
