// M20, the review (05 M20, S0-102, S0-103; the S7-Seats F1 board): "Offer a ride", "3 of 3", the route's map
// when the caller has one, the facts as rows (where from, where to, the day and the times, the seats), the
// visibility notice and Publish. While the publish runs, Publish is busy and pressed again does nothing; the
// screen never shows a price, a car or instant booking before their steps.
import { fireEvent, screen } from '@testing-library/react-native';
import { View } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { initialPublishForm, type PublishForm } from '../form';
import { PublishReviewScreen } from '../screens/PublishReviewScreen';

const NOW = new Date('2026-12-14T06:41:00Z'); // Monday 14 Dec, 08:41 in Beirut
const handlers = { onBack: jest.fn(), onPublish: jest.fn() };
const campus = { code: 'CST', short_name: 'CST Mar Roukoz' };

const toCampus: PublishForm = {
  ...initialPublishForm(NOW, 'id-CST'),
  direction: 'to_campus',
  place: { label: 'Kaslik exit', lat: 33.98, lng: 35.61 },
  day: '2026-12-15',
  leaveAt: '07:25',
  arriveBy: '08:05',
  seats: 3,
};
const fromCampus: PublishForm = {
  ...toCampus,
  direction: 'from_campus',
  leaveAt: '17:30',
  arriveBy: null,
  seats: 1,
};

describe('PublishReviewScreen (M20)', () => {
  beforeEach(() => Object.values(handlers).forEach((handler) => handler.mockClear()));

  it('has the top bar with "3 of 3" and goes back', async () => {
    await renderWithI18n(<PublishReviewScreen form={toCampus} campus={campus} {...handlers} />);
    expect(screen.getByRole('header', { name: 'Offer a ride' })).toBeOnTheScreen();
    expect(screen.getByText('3 of 3')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(handlers.onBack).toHaveBeenCalledTimes(1);
  });

  it('shows a trip to the campus: the start, the campus, the day, the times and the seats', async () => {
    await renderWithI18n(<PublishReviewScreen form={toCampus} campus={campus} {...handlers} />);
    expect(screen.getByText('From · your start')).toBeOnTheScreen();
    expect(screen.getByText('Kaslik exit')).toBeOnTheScreen();
    expect(screen.getByText('To · campus')).toBeOnTheScreen();
    expect(screen.getByText('CST Mar Roukoz')).toBeOnTheScreen();
    expect(screen.getByText('Tue 15 Dec')).toBeOnTheScreen();
    expect(screen.getByText('Leave 07:25 · at CST by 08:05')).toBeOnTheScreen();
    expect(screen.getByText('3 seats')).toBeOnTheScreen();
  });

  it('shows a weekly trip as its first day, then every weekday', async () => {
    await renderWithI18n(
      <PublishReviewScreen form={{ ...toCampus, repeat: true }} campus={campus} {...handlers} />,
    );
    expect(screen.getByText('Tue 15 Dec, then every Tuesday')).toBeOnTheScreen();
    expect(screen.queryByText('Tue 15 Dec')).toBeNull();
  });

  it('shows a trip from the campus with its departure and no promise', async () => {
    await renderWithI18n(<PublishReviewScreen form={fromCampus} campus={campus} {...handlers} />);
    expect(screen.getByText('From · campus')).toBeOnTheScreen();
    expect(screen.getByText("To · where you're heading")).toBeOnTheScreen();
    expect(screen.getByText('Leave CST at 17:30')).toBeOnTheScreen();
    expect(screen.getByText('1 seat')).toBeOnTheScreen();
    expect(screen.queryByText(/ by /)).toBeNull();
  });

  it('says who sees the route, and shows no price, car or instant booking', async () => {
    await renderWithI18n(<PublishReviewScreen form={toCampus} campus={campus} {...handlers} />);
    expect(screen.getByText(/visible to signed-in USJ members searching/)).toBeOnTheScreen();
    expect(screen.queryByText(/\$|per seat|Instant booking|Toyota|Kia/i)).toBeNull();
  });

  it("draws the caller's map when there is one", async () => {
    await renderWithI18n(
      <PublishReviewScreen
        form={toCampus}
        campus={campus}
        map={<View testID="route-map" />}
        {...handlers}
      />,
    );
    expect(screen.getByTestId('route-map')).toBeOnTheScreen();
  });

  it("names the trip's car among the facts, and nothing without one (05 M20, X1)", async () => {
    const view = await renderWithI18n(
      <PublishReviewScreen form={toCampus} campus={campus} {...handlers} />,
    );
    expect(screen.queryByText('Grey Zephyrine Moulin')).toBeNull();
    await view.unmount();
    await renderWithI18n(
      <PublishReviewScreen
        form={toCampus}
        campus={campus}
        car="Grey Zephyrine Moulin"
        {...handlers}
      />,
    );
    expect(screen.getByText('Grey Zephyrine Moulin')).toBeOnTheScreen();
  });

  it('publishes once with Publish', async () => {
    await renderWithI18n(<PublishReviewScreen form={toCampus} campus={campus} {...handlers} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    expect(handlers.onPublish).toHaveBeenCalledTimes(1);
  });

  it('is busy while the publish runs, and pressed again does nothing', async () => {
    await renderWithI18n(
      <PublishReviewScreen form={toCampus} campus={campus} publishing {...handlers} />,
    );
    const publish = screen.getByRole('button', { name: 'Publish' });
    expect(publish).toBeBusy();
    await fireEvent.press(publish);
    expect(handlers.onPublish).not.toHaveBeenCalled();
  });
});
