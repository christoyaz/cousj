// M41, the contest sheet (05 M41, S0-116; B38): the reasons as radios, the optional note (500 characters), the
// moderator line and Send. It takes typed props and calls no server; the modal sheet around it is the host's.
import { fireEvent, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { Keyboard } from 'react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n } from '../../../test/render';
import { ContestSheet } from '../screens/ContestSheet';

const UNTIL = new Date('2026-12-19T07:51:00+02:00');

const render = async (over: Partial<ComponentProps<typeof ContestSheet>> = {}) => {
  const onSubmit = jest.fn<undefined, [{ reasonCode: string; note: string }]>();
  const onClose = jest.fn();
  await renderWithI18n(
    <ContestSheet
      subject="passenger_no_show"
      until={UNTIL}
      submitting={false}
      onSubmit={onSubmit}
      onClose={onClose}
      {...over}
    />,
  );
  return { onSubmit, onClose };
};

describe('ContestSheet', () => {
  it('asks what happened, shows the window and the moderator line', async () => {
    await render();
    expect(screen.getByRole('header', { name: 'What happened at the pickup?' })).toBeOnTheScreen();
    expect(screen.getByText('You can contest until Sat 19 Dec, 07:51')).toBeOnTheScreen();
    expect(screen.getByText('A moderator decides. Nothing changes until then.')).toBeOnTheScreen();
  });

  it("offers the passenger's four reasons as radios", async () => {
    await render();
    for (const name of [
      'I was there',
      "The driver didn't come or didn't wait",
      'App or GPS problem',
      'Other',
    ]) {
      expect(screen.getByRole('radio', { name })).toBeOnTheScreen();
    }
  });

  it("offers the driver's four reasons as radios", async () => {
    await render({ subject: 'driver_no_show' });
    for (const name of [
      'I came',
      "The passenger wasn't at the pickup",
      'App or GPS problem',
      'Other',
    ]) {
      expect(screen.getByRole('radio', { name })).toBeOnTheScreen();
    }
  });

  it('cannot send before a reason is chosen', async () => {
    const { onSubmit } = await render();
    await screen.findByRole('button', { name: 'Send' });
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('sends the chosen reason code with the note trimmed', async () => {
    const { onSubmit } = await render();
    await fireEvent.press(await screen.findByRole('radio', { name: 'App or GPS problem' }));
    await fireEvent.changeText(
      screen.getByLabelText('Anything to add (optional)'),
      '  The map froze  ',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit).toHaveBeenCalledWith({
      reasonCode: 'app_or_gps_error',
      note: 'The map froze',
    });
  });

  it('sends an empty note when none was written', async () => {
    const { onSubmit } = await render();
    await fireEvent.press(await screen.findByRole('radio', { name: 'I was there' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit).toHaveBeenCalledWith({ reasonCode: 'i_was_there', note: '' });
  });

  it('takes at most 500 characters of note', async () => {
    const { onSubmit } = await render();
    await fireEvent.press(await screen.findByRole('radio', { name: 'Other' }));
    await fireEvent.changeText(
      screen.getByLabelText('Anything to add (optional)'),
      'x'.repeat(520),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit.mock.calls[0]?.[0].note).toHaveLength(500);
  });

  it('shows a refusal above Send and sends nothing more while it is busy', async () => {
    const { onSubmit } = await render({
      submitting: true,
      error: 'The contest window has closed.',
    });
    expect(await screen.findByText('The contest window has closed.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('closes from Close', async () => {
    const { onClose } = await render();
    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves room between wrapped reason rows for two 8 dp slops, so each target stays 48 dp', async () => {
    await render();
    const group = screen.getByTestId('contest.reasons');
    expect(group.props.style).toMatchObject({ rowGap: 16, columnGap: 8 });
  });

  it("asks why the driver was late, with the design's four reasons", async () => {
    await render({ subject: 'late_arrival' });
    expect(screen.getByRole('header', { name: 'Why were you late?' })).toBeOnTheScreen();
    for (const name of ['Accident or emergency', 'Road closure', 'Police check', 'Other']) {
      expect(screen.getByRole('radio', { name })).toBeOnTheScreen();
    }
    expect(screen.queryByRole('radio', { name: 'I came' })).not.toBeOnTheScreen();
  });

  it('tells the driver, before they type, that only they and the moderators can read the note', async () => {
    await render({ subject: 'late_arrival' });
    expect(
      screen.getByText('Only you and the moderators can read what you write here.'),
    ).toBeOnTheScreen();
  });

  it('shows no such warning for a no-show contest', async () => {
    await render();
    expect(screen.queryByText(/can read what you write/)).not.toBeOnTheScreen();
  });

  it('sends a late reason code', async () => {
    const { onSubmit } = await render({ subject: 'late_arrival' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Road closure' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit).toHaveBeenCalledWith({ reasonCode: 'road_closure', note: '' });
  });
});

describe('offline (05 §4.1, S-OFF)', () => {
  beforeEach(() => setConnection({ offline: true }));
  afterEach(() => resetConnection());

  it('greys sending a contest and says why', async () => {
    await render();
    await fireEvent.press(screen.getAllByRole('radio')[0] as ReturnType<typeof screen.getByRole>);
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(screen.getByText('This needs an internet connection.')).toBeOnTheScreen();
  });
});

describe('the keyboard', () => {
  // The note's field goes away once the contest is sent: closing the keyboard then is too late on Android.
  it('is put away on « Send », before the contest is sent', async () => {
    const calls: string[] = [];
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {
      calls.push('dismiss');
    });
    const { onSubmit } = await render();
    onSubmit.mockImplementation(() => {
      calls.push('send');
      return undefined;
    });
    await fireEvent.press(await screen.findByRole('radio', { name: 'I was there' }));
    await fireEvent.press(screen.getByTestId('contest.send'));
    expect(calls).toEqual(['dismiss', 'send']);
    dismiss.mockRestore();
  });
});
