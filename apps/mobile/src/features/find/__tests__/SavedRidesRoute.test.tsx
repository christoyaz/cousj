// M69, Saved rides (05 M69; the board; B91): the list with its count, a delete button per ride, the line on alerts,
// and the loading, empty and error states. The calls are replaced here; fictitious places only.
import type { Campus, RpcResult, SavedSearch } from '@cousj/api-client';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { resetConnection, setConnection } from '../../../lib/connection';
import { SavedRidesRoute } from '../index';

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));

const mockList = jest.fn<Promise<RpcResult<SavedSearch[]>>, [unknown, AbortSignal]>();
const mockDelete = jest.fn<Promise<RpcResult<{ id: string }>>, [unknown, string, AbortSignal]>();
const mockCampuses = jest.fn<Promise<RpcResult<Campus[]>>, [unknown, AbortSignal]>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listSavedSearches: (client: unknown, signal: AbortSignal) => mockList(client, signal),
  deleteSavedSearch: (client: unknown, id: string, signal: AbortSignal) =>
    mockDelete(client, id, signal),
  listCampuses: (client: unknown, signal: AbortSignal) => mockCampuses(client, signal),
}));

const CAMPUS = { id: 'c1', code: 'CST', short_name: 'CST Mar Roukoz' } as unknown as Campus;
const ride = (id: string, extra: Partial<SavedSearch> = {}): SavedSearch => ({
  id,
  campusId: 'c1',
  direction: 'to_campus',
  pin: { lat: 33.9, lng: 35.5 },
  pointLabel: 'Gemmayzeh',
  weekdays: 1,
  windowStart: '07:25',
  windowEnd: '07:55',
  ...extra,
});
const ok = <T,>(data: T): RpcResult<T> => ({ data, error: null });
const failed: RpcResult<never> = { data: null, error: { code: 'unknown', params: {}, hint: null } };

async function open() {
  await renderWithI18n(<SavedRidesRoute />);
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCampuses.mockResolvedValue(ok([CAMPUS]));
  mockList.mockResolvedValue(
    ok([ride('s1'), ride('s2', { direction: 'from_campus', pointLabel: 'Jal el Dib' })]),
  );
});

describe('SavedRidesRoute (M69)', () => {
  it('lists the saved rides with their count and the line on alerts', async () => {
    await open();
    expect(screen.getByText('2 of 5 saved')).toBeOnTheScreen();
    expect(screen.getByText('To CST Mar Roukoz, by 07:55')).toBeOnTheScreen();
    expect(screen.getByText('From Gemmayzeh · Mondays')).toBeOnTheScreen();
    expect(screen.getByText(/^We tell you when a ride matches/u)).toBeOnTheScreen();
  });

  it('a ride at a campus that closed stays listed', async () => {
    mockCampuses.mockResolvedValue(ok([]));
    await open();
    expect(screen.getByText('To a closed campus, by 07:55')).toBeOnTheScreen();
  });

  it('deletes one ride by its own named button, and drops the row', async () => {
    mockDelete.mockResolvedValue(ok({ id: 's1' }));
    await open();
    const button = screen.getByRole('button', {
      name: 'Delete saved ride: To CST Mar Roukoz, by 07:55, From Gemmayzeh · Mondays',
    });
    expectTouchTarget(button);
    await fireEvent.press(button);
    await act(async () => {});
    expect(mockDelete).toHaveBeenCalledWith('client', 's1', expect.anything());
    expect(screen.queryByText('To CST Mar Roukoz, by 07:55')).toBeNull();
    expect(screen.getByText('1 of 5 saved')).toBeOnTheScreen();
  });

  it('a ride already gone is dropped too', async () => {
    mockDelete.mockResolvedValue({
      data: null,
      error: { code: 'not_found', params: {}, hint: 'errors.not_found' },
    });
    await open();
    await fireEvent.press(screen.getByRole('button', { name: /by 07:55, From/u }));
    await act(async () => {});
    expect(screen.queryByText('To CST Mar Roukoz, by 07:55')).toBeNull();
  });

  it('a failed delete keeps the row and says so', async () => {
    mockDelete.mockResolvedValue(failed);
    await open();
    await fireEvent.press(screen.getByRole('button', { name: /by 07:55, From/u }));
    await act(async () => {});
    expect(screen.getByText('To CST Mar Roukoz, by 07:55')).toBeOnTheScreen();
    expect(screen.getByText("Couldn't delete it. Try again.")).toBeOnTheScreen();
  });

  it('two rides with the same first line have their own Delete names', async () => {
    mockList.mockResolvedValue(
      ok([ride('s1'), ride('s2', { pointLabel: 'Jal el Dib', weekdays: 4 })]),
    );
    await open();
    for (const detail of ['From Gemmayzeh · Mondays', 'From Jal el Dib · Wednesdays']) {
      expect(
        screen.getByRole('button', {
          name: `Delete saved ride: To CST Mar Roukoz, by 07:55, ${detail}`,
        }),
      ).toBeOnTheScreen();
    }
  });

  it('a from-campus window is read aloud as between two times', async () => {
    mockList.mockResolvedValue(
      ok([ride('s2', { direction: 'from_campus', windowStart: '17:00', windowEnd: '18:30' })]),
    );
    await open();
    expect(screen.getByLabelText('From CST Mar Roukoz, between 17:00 and 18:30')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: 'Delete saved ride: From CST Mar Roukoz, between 17:00 and 18:30, To Gemmayzeh · Mondays',
      }),
    ).toBeOnTheScreen();
  });

  it('a second press while a delete runs sends nothing', async () => {
    jest.useFakeTimers();
    mockDelete.mockReturnValue(new Promise(() => {}));
    await open();
    const button = screen.getByRole('button', { name: /by 07:55, From/u });
    await fireEvent.press(button);
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(mockDelete).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('a read and a delete that hear nothing for 10 s are given up', async () => {
    jest.useFakeTimers();
    await open();
    const [, readSignal] = mockList.mock.calls[0] ?? [];
    mockDelete.mockReturnValue(new Promise(() => {}));
    await fireEvent.press(screen.getByRole('button', { name: /by 07:55, From/u }));
    const signal = mockDelete.mock.calls[0]?.[2];
    expect(signal?.aborted).toBe(false);
    await act(() => jest.advanceTimersByTimeAsync(10_000));
    expect(signal?.aborted).toBe(true);
    // The read had already answered: its timer was cleared, so it was never aborted.
    expect(readSignal?.aborted).toBe(false);
    jest.useRealTimers();
  });

  it('a read that hears nothing is aborted at 10 s', async () => {
    jest.useFakeTimers();
    mockList.mockReturnValue(new Promise(() => {}));
    await open();
    const signal = mockList.mock.calls[0]?.[1];
    await act(() => jest.advanceTimersByTimeAsync(9_999));
    expect(signal?.aborted).toBe(false);
    await act(() => jest.advanceTimersByTimeAsync(1));
    expect(signal?.aborted).toBe(true);
    jest.useRealTimers();
  });

  it('Get help under the error opens help', async () => {
    mockList.mockResolvedValue(failed);
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockPush).toHaveBeenCalledWith('/help');
  });

  it('with none saved, says how to save one', async () => {
    mockList.mockResolvedValue(ok([]));
    await open();
    expect(
      screen.getByText('No saved rides yet. Save one from your search results.'),
    ).toBeOnTheScreen();
  });

  it('a failed read offers Try again, which reads again', async () => {
    mockList.mockResolvedValueOnce(failed);
    await open();
    expect(screen.getByText("Couldn't load your saved rides.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => {});
    expect(screen.getByText('2 of 5 saved')).toBeOnTheScreen();
  });

  it('a failed campuses read is the error state too, and Try again reads it again', async () => {
    mockCampuses.mockResolvedValueOnce(failed);
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => {});
    expect(screen.getByText('To CST Mar Roukoz, by 07:55')).toBeOnTheScreen();
  });

  it('offline: says so, greys every Delete and gives the reason', async () => {
    await open();
    await act(async () => {
      setConnection({ offline: true });
      await Promise.resolve();
    });
    expect(screen.getByText(/You're offline/u)).toBeOnTheScreen();
    expect(screen.getByText('This needs an internet connection.')).toBeOnTheScreen();
    for (const button of screen.getAllByRole('button', { name: /^Delete saved ride:/u })) {
      expect(button).toBeDisabled();
    }
    await act(async () => {
      resetConnection();
      await Promise.resolve();
    });
  });

  it('a delete that throws keeps the row and frees its button', async () => {
    mockDelete.mockRejectedValue(new Error('boom'));
    await open();
    await fireEvent.press(screen.getByRole('button', { name: /by 07:55, From/u }));
    await act(async () => {});
    expect(screen.getByText('To CST Mar Roukoz, by 07:55')).toBeOnTheScreen();
    expect(screen.getByText("Couldn't delete it. Try again.")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /by 07:55, From/u })).toBeEnabled();
  });

  it('a read that throws is the error state', async () => {
    mockList.mockRejectedValue(new Error('boom'));
    await open();
    expect(screen.getByText("Couldn't load your saved rides.")).toBeOnTheScreen();
  });
});
