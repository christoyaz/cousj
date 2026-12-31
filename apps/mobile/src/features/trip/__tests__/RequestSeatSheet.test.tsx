// M27, the "Request a seat" sheet over the trip (05 M27, S0-95, S0-109, S0-160; 03 create_ride_request; B31):
// the title, the driver's full name with the day and the campus, your pickup with its range and the
// driver's detour, the optional note (200 characters, trimmed), no expiry line, and "Request a seat" with
// its busy and error states. Fictitious personas; every instant is given in UTC and read in Beirut time.
import { fireEvent, screen } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { RequestSeatSheet, type RequestSeatSheetProps } from '../screens/RequestSeatSheet';

const at = (iso: string) => new Date(iso);
const J = ' ⁠';
const SAT = at('2026-10-10T04:12:00Z'); // Sat 10 Oct, 07:12 in Beirut

const sheet = (over: Partial<RequestSeatSheetProps> = {}) => (
  <RequestSeatSheet
    driverName="Karim Haddad"
    departureAt={at('2026-10-12T04:25:00Z')}
    campus={{ shortName: 'CST Mar Roukoz' }}
    stop={{
      direction: 'to_campus',
      label: 'Jal el Dib, by the bus stop',
      pickupEtaAt: at('2026-10-12T04:41:00Z'),
      detourMinDisplay: 6,
    }}
    now={SAT}
    onSubmit={jest.fn()}
    {...over}
  />
);
const submit = () => screen.getByRole('button', { name: 'Request a seat' });

describe('RequestSeatSheet (05 M27)', () => {
  it("opens with its title as a header, then the driver's full name, the day and the campus", async () => {
    await renderWithI18n(sheet());
    expect(screen.getByRole('header', { name: 'Request a seat' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Request a seat' })).toHaveProp(
      'testID',
      'sheet-title',
    );
    expect(screen.getByText('Karim Haddad · Mon 12 Oct · To CST Mar Roukoz')).toBeOnTheScreen();
  });

  it('reads the subtitle day in full, "Monday 12 October" (a11y annotations, M27)', async () => {
    await renderWithI18n(sheet());
    expect(screen.getByText('Karim Haddad · Mon 12 Oct · To CST Mar Roukoz')).toHaveProp(
      'accessibilityLabel',
      'Karim Haddad · Monday 12 October · To CST Mar Roukoz',
    );
  });

  // 04 §2.3: the server's detour_min_display, ceil(detour_s × tod_factor / 60), shown as given. Its
  // detour_s of 214 s would round to 4 on the client; the server says 6 at this hour.
  it("shows your pickup: its label, the range with thin spaces and the server's added minutes", async () => {
    await renderWithI18n(sheet());
    expect(screen.getByText('Your pickup')).toBeOnTheScreen();
    expect(screen.getByText('Jal el Dib, by the bus stop')).toBeOnTheScreen();
    const detail = screen.getByText(`07:39${J}–${J}07:43 · adds 6 min for the driver`);
    expect(detail).toHaveProp(
      'accessibilityLabel',
      'Pickup between 07:39 and 07:43, adds 6 min for the driver',
    );
  });

  it('shows no expiry line and no deadline (S0-109, S0-160)', async () => {
    await renderWithI18n(sheet());
    expect(visibleTexts().join('|')).not.toMatch(/expire|doesn't answer|07:10/i);
  });

  it('has the optional note with its counter, and sends it trimmed', async () => {
    const onSubmit = jest.fn();
    await renderWithI18n(sheet({ onSubmit }));
    expect(screen.getByText('0 / 200')).toBeOnTheScreen();
    await fireEvent.changeText(
      screen.getByLabelText('Note to the driver (optional)'),
      '  By the pharmacy  ',
    );
    await fireEvent.press(submit());
    expect(onSubmit).toHaveBeenCalledWith({ note: 'By the pharmacy' });
  });

  it('sends an empty note when none is written', async () => {
    const onSubmit = jest.fn();
    await renderWithI18n(sheet({ onSubmit }));
    await fireEvent.press(submit());
    expect(onSubmit).toHaveBeenCalledWith({ note: '' });
  });

  it('is busy while sending: a second tap sends nothing new', async () => {
    const onSubmit = jest.fn();
    await renderWithI18n(sheet({ onSubmit, submitting: true }));
    expect(submit()).toHaveProp('accessibilityState', expect.objectContaining({ busy: true }));
    await fireEvent.press(submit());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the server's message above the button when sending failed, and can send again", async () => {
    const onSubmit = jest.fn();
    await renderWithI18n(sheet({ onSubmit, error: 'No seats left on this trip.' }));
    const texts = visibleTexts();
    expect(texts.indexOf('No seats left on this trip.')).toBeGreaterThan(-1);
    expect(texts.indexOf('No seats left on this trip.')).toBeLessThan(
      texts.lastIndexOf('Request a seat'),
    );
    await fireEvent.press(submit());
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('has a 48 dp button with the seat icon', async () => {
    await renderWithI18n(sheet());
    expectTouchTarget(submit());
    expect(
      screen.getByTestId('trip.request.submit-icon', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('from a campus: "Your drop-off", the "From" line, and no pickup range', async () => {
    await renderWithI18n(
      sheet({ stop: { direction: 'from_campus', label: 'Jal el Dib, by the bus stop' } }),
    );
    expect(screen.getByText('Your drop-off')).toBeOnTheScreen();
    expect(screen.getByText('Karim Haddad · Mon 12 Oct · From CST Mar Roukoz')).toBeOnTheScreen();
    expect(screen.queryByText(/adds/)).toBeNull();
  });
});

it('has a visible Close, so no drag is needed to leave (05 M27; a11y P9, G8)', async () => {
  const onClose = jest.fn();
  await renderWithI18n(sheet({ onClose }));
  await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('holds Close while the request is being sent (05 M27)', async () => {
  await renderWithI18n(sheet({ onClose: jest.fn(), submitting: true }));
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
});

describe('offline (05 §4.1, S-OFF)', () => {
  afterEach(() => resetConnection());

  it('greys the request and says why', async () => {
    setConnection({ offline: true });
    await renderWithI18n(sheet());
    expect(submit()).toBeDisabled();
    expect(screen.getByText('This needs an internet connection.')).toBeOnTheScreen();
  });
});

describe('RequestSeatSheet on a weekly trip (05 M27, S0-90; B37)', () => {
  const everyMonday = () => screen.getByRole('switch', { name: 'Every Monday' });

  it('offers no weekly switch on a one-off trip', async () => {
    await renderWithI18n(sheet());
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('starts off, says what it does, and sends one day until switched on', async () => {
    const onSubmit = jest.fn();
    await renderWithI18n(sheet({ onSubmit, weeklyOn: 'Monday' }));
    expect(everyMonday()).not.toBeChecked();
    expect(screen.getByText('Renews every week until you or the driver stop it')).toBeOnTheScreen();
    await fireEvent.press(submit());
    expect(onSubmit).toHaveBeenLastCalledWith({ note: '' });
    await fireEvent.press(everyMonday());
    expect(everyMonday()).toBeChecked();
    await fireEvent.press(submit());
    expect(onSubmit).toHaveBeenLastCalledWith({ note: '', weekly: true });
  });

  it('starts on when the search asked for every week', async () => {
    const onSubmit = jest.fn();
    await renderWithI18n(sheet({ onSubmit, weeklyOn: 'Monday', weeklyPreset: true }));
    expect(everyMonday()).toBeChecked();
    await fireEvent.press(submit());
    expect(onSubmit).toHaveBeenLastCalledWith({ note: '', weekly: true });
  });

  it('sends one day on a one-off trip, whatever the search asked', async () => {
    const onSubmit = jest.fn();
    await renderWithI18n(sheet({ onSubmit, weeklyPreset: true }));
    await fireEvent.press(submit());
    expect(onSubmit).toHaveBeenLastCalledWith({ note: '' });
  });

  it('cannot be switched while the request is sent', async () => {
    await renderWithI18n(sheet({ weeklyOn: 'Monday', submitting: true }));
    expect(everyMonday()).toBeDisabled();
  });
});

it('marks your pickup with a teal dot, hidden from the screen reader (M27)', async () => {
  await renderWithI18n(sheet());
  const dot = screen.getByTestId('trip.request.pickup-dot', { includeHiddenElements: true });
  expect(dot.props['accessibilityElementsHidden']).toBe(true);
});
