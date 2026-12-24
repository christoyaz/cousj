// M06b "About you" (05 M06b, S0-141): the second first-run page. Faculty and Campus are two groups of radio
// chips (no dropdown in `src/ui`, as M44's faculty is), each option by its name; Continue stays grey until both
// are chosen. A group that has not loaded is a placeholder, a failed one S-ERR with Try again. Fictitious data.
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { renderWithI18n } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import {
  AboutYouScreen,
  type AboutYouScreenProps,
  type ChoiceGroup,
} from '../screens/AboutYouScreen';

const FACULTIES = [
  { id: 'FTEST', name: 'Faculty of Testing' },
  { id: 'SFIX', name: 'School of Fixtures' },
] as const;
const CAMPUSES = [
  { id: 'c-one', name: 'Campus One' },
  { id: 'c-two', name: 'Campus Two' },
] as const;

const ready = (
  options: Extract<ChoiceGroup, { status: 'ready' }>['options'],
  selected: string | null,
  onSelect = jest.fn(),
): ChoiceGroup => ({ status: 'ready', options, selected, onSelect });

function props(over: Partial<AboutYouScreenProps> = {}): AboutYouScreenProps {
  return {
    faculty: ready(FACULTIES, null),
    campus: ready(CAMPUSES, null),
    onContinue: jest.fn(),
    saving: false,
    ...over,
  };
}

describe('AboutYouScreen (M06b)', () => {
  // A view gives no touch outside itself, so the chips' 8 dp slop needs room inside their group (05 §14).
  it('gives a one-row group of chips its 48 dp touch area', async () => {
    await renderWithI18n(<AboutYouScreen {...props()} />);
    for (const name of ['Faculty', 'Campus']) {
      const group = screen.getByLabelText(name);
      expect(group.props.accessibilityRole).toBe('radiogroup');
      expect(group).toHaveStyle({ paddingVertical: 8, rowGap: 16 });
    }
  });

  it('shows the headline, then Faculty and Campus, each option a radio, the chosen ones checked', async () => {
    await renderWithI18n(
      <AboutYouScreen
        {...props({ faculty: ready(FACULTIES, 'SFIX'), campus: ready(CAMPUSES, 'c-one') })}
      />,
    );
    expect(screen.getByRole('header', { name: 'About you' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Faculty' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Campus' })).toBeOnTheScreen();
    expect(
      screen.getByRole('radio', { name: 'School of Fixtures', checked: true }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('radio', { name: 'Faculty of Testing', checked: false }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Campus One', checked: true })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Campus Two', checked: false })).toBeOnTheScreen();
  });

  it('gives every chip 48 dp to touch: room around each group and between its rows (07 §9.4)', async () => {
    await renderWithI18n(<AboutYouScreen {...props()} />);
    for (const name of ['Faculty', 'Campus']) {
      const group = screen.getByTestId(`aboutYou-${name.toLowerCase()}-group`);
      expect(StyleSheet.flatten(group.props.style as ViewStyle)).toMatchObject({
        paddingVertical: 8,
        rowGap: 16,
      });
    }
  });

  it('has no None option: both choices are needed', async () => {
    await renderWithI18n(<AboutYouScreen {...props()} />);
    expect(screen.queryByRole('radio', { name: 'None' })).toBeNull();
  });

  it('says where each choice shows', async () => {
    await renderWithI18n(<AboutYouScreen {...props()} />);
    expect(
      screen.getByText(
        'Shown on your profile and, to people you ride with, on your person card only. Never on trip cards, the map or search results.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Only you see your campus.')).toBeOnTheScreen();
  });

  it('choosing an option tells the caller; the chosen chip is not toggled off', async () => {
    const onFaculty = jest.fn();
    const onCampus = jest.fn();
    await renderWithI18n(
      <AboutYouScreen
        {...props({
          faculty: ready(FACULTIES, 'SFIX', onFaculty),
          campus: ready(CAMPUSES, null, onCampus),
        })}
      />,
    );
    await fireEvent.press(screen.getByRole('radio', { name: 'Faculty of Testing' }));
    expect(onFaculty).toHaveBeenLastCalledWith('FTEST');
    await fireEvent.press(screen.getByRole('radio', { name: 'Campus Two' }));
    expect(onCampus).toHaveBeenLastCalledWith('c-two');
    onFaculty.mockClear();
    await fireEvent.press(screen.getByRole('radio', { name: 'School of Fixtures' }));
    expect(onFaculty).not.toHaveBeenCalled();
  });

  it.each([
    ['no faculty', null, 'c-one'],
    ['no campus', 'SFIX', null],
    ['neither', null, null],
  ])(
    'Continue is grey with %s chosen, and a press sends nothing',
    async (_name, faculty, campus) => {
      const onContinue = jest.fn();
      await renderWithI18n(
        <AboutYouScreen
          {...props({
            faculty: ready(FACULTIES, faculty),
            campus: ready(CAMPUSES, campus),
            onContinue,
          })}
        />,
      );
      const button = screen.getByRole('button', { name: 'Continue' });
      expect(button).toBeDisabled();
      await fireEvent.press(button);
      expect(onContinue).not.toHaveBeenCalled();
    },
  );

  it('Continue is live once both are chosen, and a press tells the caller', async () => {
    const onContinue = jest.fn();
    await renderWithI18n(
      <AboutYouScreen
        {...props({
          faculty: ready(FACULTIES, 'SFIX'),
          campus: ready(CAMPUSES, 'c-two'),
          onContinue,
        })}
      />,
    );
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('while it saves, Continue is busy and a press sends nothing', async () => {
    const onContinue = jest.fn();
    await renderWithI18n(
      <AboutYouScreen
        {...props({
          faculty: ready(FACULTIES, 'SFIX'),
          campus: ready(CAMPUSES, 'c-two'),
          onContinue,
          saving: true,
        })}
      />,
    );
    const button = screen.getByRole('button', { name: 'Continue' });
    expect(button).toBeBusy();
    await fireEvent.press(button);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('while it saves, the chips are locked: a press changes nothing', async () => {
    const onFaculty = jest.fn();
    await renderWithI18n(
      <AboutYouScreen
        {...props({
          faculty: ready(FACULTIES, 'SFIX', onFaculty),
          campus: ready(CAMPUSES, 'c-two'),
          saving: true,
        })}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Faculty of Testing' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Campus One' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Faculty of Testing' }));
    expect(onFaculty).not.toHaveBeenCalled();
  });

  // The page sat under the status bar in review: it draws its own top inset and the surface behind it.
  it('starts below the status bar, at the top safe-area inset plus 24 dp', async () => {
    const { frame, insets } = safeArea.initialWindowMetrics;
    await renderWithI18n(
      <SafeAreaProvider initialMetrics={{ frame, insets: { ...insets, top: 40 } }}>
        <AboutYouScreen {...props()} />
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId('about-you-screen')).toHaveStyle({ paddingTop: 64 });
  });

  it("draws the route's notice (a refusal snackbar) above Continue", async () => {
    await renderWithI18n(
      <AboutYouScreen {...props({ notice: <View testID="fixture-notice" /> })} />,
    );
    expect(screen.getByTestId('fixture-notice')).toBeOnTheScreen();
  });

  it('each chip is a 48 dp target', async () => {
    await renderWithI18n(<AboutYouScreen {...props()} />);
    expectTouchTarget(screen.getByRole('radio', { name: 'Faculty of Testing' }));
    expectTouchTarget(screen.getByRole('radio', { name: 'Campus One' }));
  });

  it('a group that has not loaded is a placeholder with no chip; Continue is grey', async () => {
    await renderWithI18n(
      <AboutYouScreen
        {...props({ faculty: { status: 'loading' }, campus: { status: 'loading' } })}
      />,
    );
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });

  it("a failed group is S-ERR with the caller's line; Try again calls back, and the other group stays", async () => {
    const onRetry = jest.fn();
    await renderWithI18n(
      <AboutYouScreen
        {...props({
          campus: {
            status: 'error',
            text: 'No connection.',
            retrying: false,
            onRetry,
            onHelp: jest.fn(),
          },
        })}
      />,
    );
    expect(screen.getByText('No connection.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('radio', { name: 'Faculty of Testing' })).toBeOnTheScreen();
  });
});
