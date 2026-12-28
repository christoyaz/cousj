// M15b "Your impact" (05 M15b, 04 §8.1, §8.2): the member's figures, each an estimate, "Not available yet" when
// there is none, the commute question and the way it is calculated. All of USJ this semester shows when the server gives totals.
import { fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { ImpactScreen, type ImpactScreenProps } from '../screens/ImpactScreen';

const MINE = { rides: 3, onBoardM: 41_500, co2G: 7_300, litresMl: 3_100, moneyMinor: null };

const props: ImpactScreenProps = {
  state: { status: 'ready', mine: MINE, counterfactual: 'not_answered', community: null },
  saving: false,
  saveError: null,
  onAnswer: jest.fn(),
  onRetry: jest.fn(),
  onHelp: jest.fn(),
};

const ANSWERS = [
  ['I drive alone', 'drive_alone'],
  ['Someone drops me off', 'dropped_off'],
  ['Bus, van or service', 'bus_taxi_service'],
  ["I walk, bike or wouldn't travel", 'walk_other'],
  ['Prefer not to say', 'not_answered'],
] as const;

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

describe('ImpactScreen (M15b)', () => {
  it('shows the four figures, rounded and said to be estimates, each read as one', async () => {
    await renderWithI18n(<ImpactScreen {...props} />);
    expect(screen.getByLabelText('Rides shared, 3')).toBeOnTheScreen();
    expect(screen.getByLabelText('Distance shared, about 42 km')).toBeOnTheScreen();
    expect(screen.getByLabelText('CO₂ saved, about 7.3 kg')).toBeOnTheScreen();
    expect(screen.getByLabelText('Fuel shared, about 3.1 litres')).toBeOnTheScreen();
    expect(screen.getByText(/^Estimated from each ride.s distance and car\.$/u)).toBeOnTheScreen();
    expect(screen.queryByText(/US\$/u)).toBeNull();
    expect(screen.queryByText(/carbon neutral|zero emission|all of USJ|together/iu)).toBeNull();
  });

  const USJ = {
    rides: 120,
    onBoardM: 1_400_000,
    co2G: 260_000,
    litresMl: 110_000,
    moneyMinor: null,
  };

  it("shows two figures for all of USJ this semester, told apart from the member's own", async () => {
    await renderWithI18n(
      <ImpactScreen
        {...props}
        state={{ status: 'ready', mine: MINE, counterfactual: null, community: USJ }}
      />,
    );
    expect(screen.getByRole('header', { name: 'All of USJ this semester' })).toBeOnTheScreen();
    expect(
      screen.getByLabelText('All of USJ this semester, Distance shared, about 1,400 km'),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText('All of USJ this semester, CO₂ saved, about 260.0 kg'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Distance shared, about 42 km')).toBeOnTheScreen();
    expect(screen.getAllByText(/^Estimated from each ride.s distance and car\.$/u)).toHaveLength(1);
  });

  it('shows the totals, said to be estimates, to a member with no ride of their own', async () => {
    await renderWithI18n(
      <ImpactScreen
        {...props}
        state={{ status: 'ready', mine: null, counterfactual: null, community: USJ }}
      />,
    );
    expect(screen.getByText('Not available yet')).toBeOnTheScreen();
    expect(screen.getByText(/^Estimated from each ride.s distance and car\.$/u)).toBeOnTheScreen();
  });

  it('says in "How is this calculated?" whose rides the totals cover', async () => {
    const state = { status: 'ready', mine: MINE, counterfactual: null } as const;
    const view = await renderWithI18n(
      <ImpactScreen {...props} state={{ ...state, community: USJ }} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'How is this calculated?' }));
    expect(screen.getByText(/^Your figures cover the rides you took/u)).toBeOnTheScreen();
    expect(screen.getByText(/^All of USJ: every member's counted rides/u)).toBeOnTheScreen();

    await view.unmount();
    await renderWithI18n(<ImpactScreen {...props} state={{ ...state, community: null }} />);
    await fireEvent.press(screen.getByRole('button', { name: 'How is this calculated?' }));
    expect(screen.queryByText(/^All of USJ:/u)).toBeNull();
  });

  it('shows money saved only when there is a figure', async () => {
    await renderWithI18n(
      <ImpactScreen
        {...props}
        state={{
          status: 'ready',
          mine: { ...MINE, moneyMinor: 1_480 },
          counterfactual: null,
          community: null,
        }}
      />,
    );
    expect(screen.getByLabelText('Money saved, about US$15')).toBeOnTheScreen();
  });

  it('with no figures says "Not available yet", never zeros, and still asks the question', async () => {
    await renderWithI18n(
      <ImpactScreen
        {...props}
        state={{ status: 'ready', mine: null, counterfactual: null, community: null }}
      />,
    );
    expect(screen.getByText('Not available yet')).toBeOnTheScreen();
    expect(visibleTexts().join(' ')).not.toMatch(/\b0(\.0)? ?(km|kg|litres)?\b/u);
    expect(screen.queryByText('Rides shared')).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
  });

  it('asks the question as optional, with the stored answer chosen', async () => {
    await renderWithI18n(
      <ImpactScreen
        {...props}
        state={{ status: 'ready', mine: MINE, counterfactual: 'dropped_off', community: null }}
      />,
    );
    expect(
      screen.getByRole('header', { name: 'Without CoUSJ, how would you usually make this trip?' }),
    ).toBeOnTheScreen();
    expect(screen.getByText(/Optional/u)).toBeOnTheScreen();
    for (const [name, value] of ANSWERS) {
      const radio = screen.getByRole('radio', { name });
      expectTouchTarget(radio);
      expect(radio.props.accessibilityState).toMatchObject({ checked: value === 'dropped_off' });
    }
  });

  it.each(ANSWERS)('"%s" sends %s', async (name, value) => {
    await renderWithI18n(
      <ImpactScreen
        {...props}
        state={{ status: 'ready', mine: MINE, counterfactual: null, community: null }}
      />,
    );
    await fireEvent.press(screen.getByRole('radio', { name }));
    expect(props.onAnswer).toHaveBeenCalledWith(value);
  });

  it('pressing the chosen answer sends nothing; while saving the answers are disabled', async () => {
    const view = await renderWithI18n(<ImpactScreen {...props} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Prefer not to say' }));
    await view.unmount();
    await renderWithI18n(<ImpactScreen {...props} saving />);
    await fireEvent.press(screen.getByRole('radio', { name: 'I drive alone' }));
    expect(props.onAnswer).not.toHaveBeenCalled();
  });

  it('a failed save is said', async () => {
    await renderWithI18n(<ImpactScreen {...props} saveError={{ code: 'network' }} />);
    expect(screen.getByText('No connection. Check your network and try again.')).toBeOnTheScreen();
  });

  it('a failed save is announced on iOS, which has no live regions', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
    await renderWithI18n(<ImpactScreen {...props} saveError={{ code: 'network' }} />);
    expect(announce.mock.calls).toEqual([
      ['No connection. Check your network and try again.', { queue: true }],
    ]);
  });

  it('after a failed save the chosen answer can be sent again', async () => {
    await renderWithI18n(<ImpactScreen {...props} saveError={{ code: 'timeout' }} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Prefer not to say' }));
    expect(props.onAnswer).toHaveBeenCalledWith('not_answered');
  });

  it('the answers are one group, named by the question', async () => {
    await renderWithI18n(<ImpactScreen {...props} />);
    expect(
      screen.getByLabelText('Without CoUSJ, how would you usually make this trip?'),
    ).toHaveProp('accessibilityRole', 'radiogroup');
  });

  it('"How is this calculated?" says whether it is open', async () => {
    await renderWithI18n(<ImpactScreen {...props} />);
    const toggle = () => screen.getByRole('button', { name: 'How is this calculated?' });
    expect(toggle().props.accessibilityState).toMatchObject({ expanded: false });
    await fireEvent.press(toggle());
    expect(toggle().props.accessibilityState).toMatchObject({ expanded: true });
  });

  it('the explanation says what is not counted and which end of the road is measured', async () => {
    await renderWithI18n(<ImpactScreen {...props} />);
    await fireEvent.press(screen.getByRole('button', { name: 'How is this calculated?' }));
    expect(screen.getByText(/Rides without a measured route are not counted\./u)).toBeOnTheScreen();
    expect(screen.getByText(/between your pickup or drop-off point and campus/u)).toBeOnTheScreen();
  });

  it('"How is this calculated?" opens the factors and their sources, and closes again', async () => {
    await renderWithI18n(<ImpactScreen {...props} />);
    const toggle = screen.getByRole('button', { name: 'How is this calculated?' });
    expectTouchTarget(toggle);
    expect(screen.queryByText(/2\.348 kg/u)).toBeNull();
    await fireEvent.press(toggle);
    expect(screen.getByText(/8\.0 litres per 100 km/u)).toBeOnTheScreen();
    expect(screen.getByText(/2\.348 kg.*US Environmental Protection Agency/u)).toBeOnTheScreen();
    await fireEvent.press(toggle);
    expect(screen.queryByText(/2\.348 kg/u)).toBeNull();
  });

  it('loading shows the placeholder; an error has Try again and Get help', async () => {
    const view = await renderWithI18n(<ImpactScreen {...props} state={{ status: 'loading' }} />);
    expect(screen.queryByRole('radio')).toBeNull();
    await view.unmount();
    await renderWithI18n(<ImpactScreen {...props} state={{ status: 'error' }} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
    expect(props.onHelp).toHaveBeenCalledTimes(1);
  });
});
