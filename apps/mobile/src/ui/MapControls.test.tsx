// MapControls (07 §5.3; 05 §4.9; S0-66): the column of 48 dp round buttons over the map, white (`surface`) at
// elevation level 2, each named: Zoom in and Zoom out (the single-pointer alternative to pinch, WCAG 2.5.1),
// Show the whole route and My location only where the screen gives them. Hidden while the sheet is at full
// height (S0-66).
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { MapControls } from './MapControls';

const ALL = ['Zoom in', 'Zoom out', 'Show the whole route', 'My location'];

describe('MapControls (07 §5.3)', () => {
  it('shows the four named buttons, top to bottom, each a 48 dp target', async () => {
    await renderWithI18n(
      <MapControls
        onZoomIn={jest.fn()}
        onZoomOut={jest.fn()}
        onFitRoute={jest.fn()}
        onLocate={jest.fn()}
      />,
    );
    const names = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string);
    expect(names).toEqual(ALL);
    ALL.forEach((name) => expectTouchTarget(screen.getByRole('button', { name })));
  });

  it('calls each button’s own action', async () => {
    const actions = {
      onZoomIn: jest.fn(),
      onZoomOut: jest.fn(),
      onFitRoute: jest.fn(),
      onLocate: jest.fn(),
    };
    await renderWithI18n(<MapControls {...actions} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Zoom in' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Show the whole route' }));
    expect(actions.onZoomIn).toHaveBeenCalledTimes(1);
    expect(actions.onFitRoute).toHaveBeenCalledTimes(1);
    expect(actions.onZoomOut).not.toHaveBeenCalled();
    expect(actions.onLocate).not.toHaveBeenCalled();
  });

  it('leaves out the route and location buttons a screen does not give', async () => {
    await renderWithI18n(<MapControls onZoomIn={jest.fn()} onZoomOut={jest.fn()} />);
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string)).toEqual([
      'Zoom in',
      'Zoom out',
    ]);
  });

  it('is hidden while the sheet is at full height', async () => {
    await renderWithI18n(<MapControls onZoomIn={jest.fn()} onZoomOut={jest.fn()} hidden />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  // Review of B14b: the look 07 §5.3 gives the column, not only its buttons.
  it('spaces the buttons 8 dp apart, each white, lifted, with no edge', async () => {
    await renderWithI18n(<MapControls onZoomIn={jest.fn()} onZoomOut={jest.fn()} />);
    expect(screen.getByTestId('map-controls')).toHaveStyle({ gap: tokens.space['2'] });
    ['zoomIn', 'zoomOut'].forEach((key) =>
      expect(screen.getByTestId(`map-controls-${key}-container`)).toHaveStyle({
        backgroundColor: tokens.color.sys.surface,
        borderWidth: 0,
        borderRadius: tokens.radius.full,
      }),
    );
  });
});
