// The route of M15b and Profile's "Your impact" row, both behind features.impact (05 §4.5 S-FLAG): the flag
// and the two RPCs are fakes at the api-client, so the hooks run as built. Fictitious figures.
import type * as ApiClient from '@cousj/api-client';
import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { useImpactRow } from '../queries';
import { ImpactRoute } from '../screens/ImpactRoute';

const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};
// The tabs stay mounted: refocus() is the tab coming into view again.
const mockFocused = new Set<() => unknown>();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual<object>('expo-router'),
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => (() => void) | undefined) =>
      useEffect(() => {
        mockFocused.add(effect);
        const end = effect();
        return () => {
          mockFocused.delete(effect);
          end?.();
        };
      }, [effect]),
    Redirect: ({ href }: { href: string }) => {
      mockRouter.replace(href);
      return null;
    },
  };
});

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
const mockFlag = jest.fn();
const mockRead = jest.fn();
const mockWrite = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<typeof ApiClient>('@cousj/api-client'),
  getFeatureFlag: (...args: unknown[]) => mockFlag(...args) as unknown,
  getImpactSummary: (...args: unknown[]) => mockRead(...args) as unknown,
  setCommuteCounterfactual: (...args: unknown[]) => mockWrite(...args) as unknown,
}));

const ok = <T,>(data: T) => Promise.resolve({ data, error: null });
const failedWith = (code: string) => () =>
  Promise.resolve({ data: null, error: { code, params: {} } });
const failed = failedWith('network');
const MINE = { rides: 3, onBoardM: 41_500, co2G: 7_300, litresMl: 3_100, moneyMinor: null };

beforeEach(() => {
  jest.clearAllMocks();
  mockFlag.mockImplementation(() => ok(true));
  mockRead.mockImplementation(() =>
    ok({ mine: MINE, counterfactual: 'not_answered', community: null }),
  );
  mockWrite.mockImplementation((_client, answer) => ok(answer));
});

// Long enough for the radio mark's animation to end inside act.
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
const refocus = async () => {
  await act(async () => {
    for (const effect of [...mockFocused]) effect();
    await Promise.resolve();
  });
  await settle();
};

describe('ImpactRoute', () => {
  it('reads features.impact, not the price switch, then the figures, under its own bar', async () => {
    await renderWithI18n(<ImpactRoute />);
    await settle();
    expect(mockFlag).toHaveBeenCalledWith(expect.anything(), 'impact', expect.anything());
    expect(mockFlag).not.toHaveBeenCalledWith(expect.anything(), 'pricing', expect.anything());
    expect(screen.getByText('Your impact')).toBeOnTheScreen();
    expect(screen.getByLabelText('CO₂ saved, about 7.3 kg')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('with the flag off goes home and reads no figures', async () => {
    mockFlag.mockImplementation(() => ok(false));
    await renderWithI18n(<ImpactRoute />);
    await settle();
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(mockRead).not.toHaveBeenCalled();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('a flag that cannot be read is the error form, not the page', async () => {
    mockFlag.mockImplementation(failed);
    await renderWithI18n(<ImpactRoute />);
    await settle();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(mockRead).not.toHaveBeenCalled();
    mockFlag.mockImplementation(() => ok(true));
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(screen.getByLabelText('Rides shared, 3')).toBeOnTheScreen();
  });

  it('saves a new answer and shows it chosen', async () => {
    await renderWithI18n(<ImpactRoute />);
    await settle();
    await fireEvent.press(screen.getByRole('radio', { name: 'I drive alone' }));
    await settle();
    expect(mockWrite).toHaveBeenCalledWith(expect.anything(), 'drive_alone', expect.anything());
    expect(screen.getByRole('radio', { name: 'I drive alone' })).toBeChecked();
  });

  it('a failed save keeps the old answer and says why', async () => {
    mockWrite.mockImplementation(failed);
    await renderWithI18n(<ImpactRoute />);
    await settle();
    await fireEvent.press(screen.getByRole('radio', { name: 'I drive alone' }));
    await settle();
    expect(screen.getByRole('radio', { name: 'Prefer not to say' })).toBeChecked();
    expect(screen.getByText('No connection. Check your network and try again.')).toBeOnTheScreen();
  });

  it.each(['timeout', 'network', 'unknown'])(
    'a save that ends in %s but was stored shows the stored answer',
    async (code) => {
      await renderWithI18n(<ImpactRoute />);
      await settle();
      mockWrite.mockImplementation(failedWith(code));
      mockRead.mockImplementation(() =>
        ok({ mine: MINE, counterfactual: 'drive_alone', community: null }),
      );
      await fireEvent.press(screen.getByRole('radio', { name: 'I drive alone' }));
      await settle();
      expect(screen.getByRole('radio', { name: 'I drive alone' })).toBeChecked();
      expect(screen.queryByText(/try again/iu)).toBeNull();
    },
  );

  it('after a failed save that cannot be checked, the shown answer can be sent again', async () => {
    await renderWithI18n(<ImpactRoute />);
    await settle();
    mockWrite.mockImplementationOnce(failed);
    mockRead.mockImplementation(failed);
    await fireEvent.press(screen.getByRole('radio', { name: 'I drive alone' }));
    await settle();
    await fireEvent.press(screen.getByRole('radio', { name: 'Prefer not to say' }));
    await settle();
    expect(mockWrite).toHaveBeenLastCalledWith(
      expect.anything(),
      'not_answered',
      expect.anything(),
    );
  });
});

describe('useImpactRow (Profile\'s "Your impact" row)', () => {
  const row = async () => {
    const hook = await renderHook(() => useImpactRow());
    await settle();
    return hook.result.current;
  };

  it("has the member's CO₂ figure", async () => {
    expect(await row()).toEqual({ co2G: 7_300 });
  });

  it('has no figure when the member has none', async () => {
    mockRead.mockImplementation(() =>
      ok({ mine: null, counterfactual: 'not_answered', community: null }),
    );
    expect(await row()).toEqual({ co2G: null });
  });

  it.each([
    ['off', () => ok(false)],
    ['unreadable', failed],
  ])('is no row when the flag is %s', async (_name, flag) => {
    mockFlag.mockImplementation(flag);
    expect(await row()).toBeNull();
    expect(mockRead).not.toHaveBeenCalled();
  });

  it('reads an unreadable flag again when the tab comes into view, not before', async () => {
    mockFlag.mockImplementation(failed);
    const hook = await renderHook(() => useImpactRow());
    await settle();
    await settle();
    expect(mockFlag).toHaveBeenCalledTimes(1);
    mockFlag.mockImplementation(() => ok(true));
    await refocus();
    expect(hook.result.current).toEqual({ co2G: 7_300 });
  });

  it('is a row with nothing under it when the figures cannot be read', async () => {
    mockRead.mockImplementation(failed);
    expect(await row()).toEqual({});
  });
});
