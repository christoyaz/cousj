// One passenger pin in M28's sheet (05 M28 as amended by S0-104; 07 §5.13; 08 V-9; B32 part M28-P3a): the full
// name with the ✓ when verified, the area and the time the passenger needs, the cheap detour as "about", "Invited"
// when the driver's own invite is pending, the note at full height only. One button, 48 dp, that selects.
import type { PassengerPin } from '@cousj/api-client';
import { fireEvent, screen } from '@testing-library/react-native';
import { expectTouchTarget } from '../../../test/touch-target';
import { renderWithI18n } from '../../../test/render';
import { PassengerPinRow } from '../screens/PassengerPinRow';

const pin = (over: Partial<PassengerPin> = {}): PassengerPin => ({
  id: 'p1',
  passenger: { firstName: 'Maya', lastName: 'Khoury', verified: false },
  area: { centre: { lat: 33.9, lng: 35.6 }, radiusM: 500, locality: 'Jounieh' },
  timeKind: 'arrive_by',
  neededAt: '2026-12-21T05:55:00Z',
  note: null,
  estDetourS: 240,
  timeDeltaS: 0,
  invited: false,
  ...over,
});

const draw = (
  over: Partial<PassengerPin> = {},
  row: { selected?: boolean; showNote?: boolean; onSelect?: () => void } = {},
) =>
  renderWithI18n(
    <PassengerPinRow
      testID="row"
      pin={pin(over)}
      selected={row.selected ?? false}
      showNote={row.showNote ?? false}
      onSelect={row.onSelect ?? jest.fn()}
    />,
  );

describe('PassengerPinRow', () => {
  it('says the full name, the area with the time, and the detour as about', async () => {
    await draw();
    expect(screen.getByText('Maya Khoury')).toBeOnTheScreen();
    expect(screen.getByText('Jounieh · by 07:55')).toBeOnTheScreen();
    expect(screen.getByText('Adds about 4 min')).toBeOnTheScreen();
  });

  it('says "from" for a passenger who leaves at a time, and a plain area when none is named', async () => {
    await draw({
      timeKind: 'depart_at',
      neededAt: '2026-12-21T15:30:00Z',
      area: { centre: { lat: 33.9, lng: 35.6 }, radiusM: 1000, locality: null },
    });
    expect(screen.getByText('Near your route · from 17:30')).toBeOnTheScreen();
  });

  it('shows the check and reads "Verified" only for a verified member', async () => {
    await draw({ passenger: { firstName: 'Maya', lastName: 'Khoury', verified: true } });
    expect(
      screen.getByRole('button', {
        name: /^Maya Khoury, Verified\. Jounieh · by 07:55\. Adds about 4 min$/,
      }),
    ).toBeOnTheScreen();
  });

  it('shows nothing for a member who is not verified (no "New" tag)', async () => {
    await draw();
    expect(
      screen.getByRole('button', { name: 'Maya Khoury. Jounieh · by 07:55. Adds about 4 min' }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/New/)).toBeNull();
    expect(screen.queryByText('Verified')).toBeNull();
  });

  it('shows Invited, in the text and in the label, while the invite is pending', async () => {
    await draw({ invited: true });
    expect(screen.getByText('Invited')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /Adds about 4 min\. Invited$/ })).toBeOnTheScreen();
  });

  it('keeps the note out of the row until the sheet is at full height', async () => {
    await draw({ note: 'Two bags, please' });
    expect(screen.queryByText('Two bags, please')).toBeNull();
  });

  it('shows the note at full height, and nothing for an empty one', async () => {
    await draw({ note: 'Two bags, please' }, { showNote: true });
    expect(screen.getByText('Two bags, please')).toBeOnTheScreen();
  });

  it('draws no note line for an empty or blank note', async () => {
    await draw({ note: '   ' }, { showNote: true });
    expect(screen.queryByTestId('row-note')).toBeNull();
  });

  it('draws the note line for a real note (so the absence above can fail)', async () => {
    await draw({ note: 'Two bags, please' }, { showNote: true });
    expect(screen.getByTestId('row-note')).toBeOnTheScreen();
  });

  it('is one 48 dp button that is selected or not, and selects on a tap', async () => {
    const onSelect = jest.fn();
    await draw({}, { selected: true, onSelect });
    const row = screen.getByRole('button', { name: /Maya Khoury/ });
    expect(row).toBeSelected();
    expectTouchTarget(row);
    await fireEvent.press(row);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

// 04 §2.6 and 05 M28 (S0-109): the refined minutes, and a late risk as a plain red line with the clock.
describe('PassengerPinRow, refined', () => {
  const numbers = (over: object = {}) => ({
    id: 'p1',
    detourS: 360,
    detourMin: 8,
    campusEtaAt: '2026-12-21T05:53:00Z',
    breaksPromise: false,
    ...over,
  });
  const show = (refined: object, promiseAt?: string | null) =>
    renderWithI18n(
      <PassengerPinRow
        testID="row"
        pin={{ ...pin(), refined: numbers(refined) }}
        promiseAt={promiseAt}
        selected={false}
        showNote={false}
        onSelect={jest.fn()}
      />,
    );

  it("says the refined minutes instead of the search's estimate", async () => {
    await show({});
    expect(screen.getByText('Adds about 8 min')).toBeOnTheScreen();
    expect(screen.queryByText('Adds about 4 min')).toBeNull();
    expect(screen.queryByText(/after your/)).toBeNull();
  });

  it('says how late the stop would make the driver, in the text and aloud', async () => {
    await show({ breaksPromise: true }, '2026-12-21T05:50:00+00:00');
    expect(screen.getByText('3 min after your 07:50')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /3 minutes after your 07:50/ })).toBeOnTheScreen();
  });

  it('says nothing about lateness from a campus, where there is no promise', async () => {
    await show({ breaksPromise: true, campusEtaAt: null }, null);
    expect(screen.queryByText(/after your/)).toBeNull();
  });
});
