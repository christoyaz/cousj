// M21, the Published page (05 M21, S0-103; the S7-Published F0 board): the pale-teal disc with the teal check,
// "Your trip is published", the trip in one line, then Find passengers now, Add the return trip (after a trip
// to the campus only) and Done. An action whose screen is not built yet is not drawn (05 M12: no dead link).
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { renderWithI18n } from '../../../test/render';
import { PublishedScreen } from '../screens/PublishedScreen';

const handlers = { onAddReturn: jest.fn(), onDone: jest.fn(), onFindPassengers: jest.fn() };
const trip = { day: '2026-12-15', campus: 'CST Mar Roukoz' } as const;

// Three-button navigation: the system's bar lies over the bottom 48 dp of the page.
const UNDER_BAR = {
  ...safeArea.initialWindowMetrics,
  insets: { ...safeArea.initialWindowMetrics.insets, bottom: 48 },
};

describe('PublishedScreen (M21)', () => {
  // Android 11 run 52243240956: "Done" lay under the system's buttons, where a tap on it is theirs.
  it('keeps the actions above the system bar', async () => {
    await renderWithI18n(
      <SafeAreaProvider initialMetrics={UNDER_BAR}>
        <PublishedScreen {...trip} direction="to_campus" {...handlers} />
      </SafeAreaProvider>,
    );
    let around = screen.getByTestId('published-done').parent;
    while (around !== null && around.props['testID'] !== 'published-actions')
      around = around.parent;
    expect(around).toHaveStyle({ paddingBottom: tokens.space[4] + 48 });
  });

  beforeEach(() => Object.values(handlers).forEach((handler) => handler.mockClear()));

  it('says the trip is published, as a header, with the trip in one line', async () => {
    await renderWithI18n(<PublishedScreen {...trip} direction="to_campus" {...handlers} />);
    expect(screen.getByRole('header', { name: 'Your trip is published' })).toBeOnTheScreen();
    expect(screen.getByText('Tue 15 Dec · To CST Mar Roukoz')).toBeOnTheScreen();
  });

  it('says the trip repeats, with the weekday: "…, then every Monday · To CST"', async () => {
    await renderWithI18n(
      <PublishedScreen {...trip} day="2026-12-21" repeat direction="to_campus" {...handlers} />,
    );
    expect(screen.getByText('Mon 21 Dec, then every Monday · To CST Mar Roukoz')).toBeOnTheScreen();
  });

  it('says it for a trip from the campus too', async () => {
    await renderWithI18n(
      <PublishedScreen {...trip} day="2026-12-22" repeat direction="from_campus" {...handlers} />,
    );
    expect(
      screen.getByText('Tue 22 Dec, then every Tuesday · From CST Mar Roukoz'),
    ).toBeOnTheScreen();
  });

  it('offers the three actions after a trip to the campus', async () => {
    await renderWithI18n(<PublishedScreen {...trip} direction="to_campus" {...handlers} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Find passengers now' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add the return trip' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(handlers.onFindPassengers).toHaveBeenCalledTimes(1);
    expect(handlers.onAddReturn).toHaveBeenCalledTimes(1);
    expect(handlers.onDone).toHaveBeenCalledTimes(1);
  });

  it('offers no return trip after a trip from the campus', async () => {
    await renderWithI18n(<PublishedScreen {...trip} direction="from_campus" {...handlers} />);
    expect(screen.getByText('Tue 15 Dec · From CST Mar Roukoz')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add the return trip' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Done' })).toBeOnTheScreen();
  });

  it('draws no Find passengers now without an action (a series with no trip yet)', async () => {
    await renderWithI18n(
      <PublishedScreen {...trip} direction="to_campus" onDone={handlers.onDone} />,
    );
    expect(screen.queryByRole('button', { name: 'Find passengers now' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add the return trip' })).toBeNull();
  });
});
