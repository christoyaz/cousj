// B94 (review-log X7-5; 05 M17): the floating search bar over the pin map and its results card. It asks once the
// member stops typing, shows a place with its area and a town as "Area, <district>", and hands the picked point
// back. Fictitious places.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Keyboard, Platform } from 'react-native';
import type { PlaceHit, RpcResult } from '@cousj/api-client';
import { renderWithI18n } from '../../../test/render';
import { PlaceSearch, SEARCH_PAUSE_MS, type PlaceSearcher } from '../screens/PlaceSearch';

const spot: PlaceHit = {
  id: 'b9400000-0000-4000-8000-000000000001',
  name: 'Zeb Quarry Bridge',
  area: false,
  locality: 'Zeb Hills',
  district: 'Metn',
  point: { lat: 33.9, lng: 35.6 },
};
const town: PlaceHit = {
  id: 'b9400000-0000-4000-8000-000000000002',
  name: 'Zeb Quarry',
  area: true,
  locality: 'Zeb Hills',
  district: 'Metn',
  point: { lat: 33.91, lng: 35.61 },
};
const found = (data: readonly PlaceHit[]): RpcResult<readonly PlaceHit[]> => ({
  data,
  error: null,
});

async function draw(search: PlaceSearcher) {
  const onPick = jest.fn();
  const onActiveChange = jest.fn();
  await renderWithI18n(
    <PlaceSearch search={search} onPick={onPick} onActiveChange={onActiveChange} />,
  );
  const box = () => screen.getByLabelText('Search for a place');
  return { onPick, onActiveChange, box };
}
const type = (box: () => ReturnType<typeof screen.getByLabelText>, text: string) =>
  fireEvent.changeText(box(), text);
const pause = () => act(() => jest.advanceTimersByTimeAsync(SEARCH_PAUSE_MS));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('PlaceSearch', () => {
  it('asks once, with the trimmed words, after the member stops typing', async () => {
    const search = jest.fn<ReturnType<PlaceSearcher>, Parameters<PlaceSearcher>>(() =>
      Promise.resolve(found([spot, town])),
    );
    const { box } = await draw(search);
    await type(box, 'ze');
    await type(box, ' zeb q ');
    expect(search).not.toHaveBeenCalled();
    await pause();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0]?.[0]).toBe('zeb q');
    expect(screen.getByRole('button', { name: 'Zeb Quarry Bridge, Zeb Hills' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Zeb Quarry, Area, Metn' })).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Zeb Quarry, Area, Metn' }).props.accessibilityHint,
    ).toBe('Moves the pin to this spot');
  });

  it('names the area of a town outside the nine districts', async () => {
    const far = { ...town, district: 'Other', locality: 'Jbeil' };
    const { box } = await draw(() => Promise.resolve(found([far])));
    await type(box, 'zeb');
    await pause();
    expect(screen.getByRole('button', { name: 'Zeb Quarry, Area, Jbeil' })).toBeOnTheScreen();
  });

  it('asks nothing for one letter', async () => {
    const search = jest.fn(() => Promise.resolve(found([])));
    const { box } = await draw(search);
    await type(box, ' z ');
    await pause();
    expect(search).not.toHaveBeenCalled();
    expect(screen.queryByText('No place found. You can still move the map.')).toBeNull();
  });

  it('hands the point back and empties itself when a place is picked', async () => {
    const { box, onPick, onActiveChange } = await draw(() => Promise.resolve(found([spot])));
    await type(box, 'zeb');
    expect(onActiveChange).toHaveBeenLastCalledWith(true);
    await pause();
    await fireEvent.press(screen.getByRole('button', { name: 'Zeb Quarry Bridge, Zeb Hills' }));
    expect(onPick).toHaveBeenCalledWith(spot.point);
    expect(box().props.value).toBe('');
    expect(screen.queryByRole('button', { name: /Zeb Quarry/u })).toBeNull();
    expect(onActiveChange).toHaveBeenLastCalledWith(false);
  });

  it('is emptied by Clear search', async () => {
    const { box } = await draw(() => Promise.resolve(found([spot])));
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    await type(box, 'zeb');
    await pause();
    await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
    expect(box().props.value).toBe('');
    expect(screen.queryByRole('button', { name: /Zeb Quarry/u })).toBeNull();
  });

  it('can be closed while empty, and lets go of the field when the keyboard closes', async () => {
    const listen = jest.spyOn(Keyboard, 'addListener');
    const { box, onActiveChange } = await draw(() => Promise.resolve(found([])));
    await fireEvent(box(), 'focus');
    expect(onActiveChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole('button', { name: 'Clear search' })).toBeOnTheScreen();
    const hidden = listen.mock.calls.find(([event]) => event === 'keyboardDidHide')?.[1];
    expect(hidden).toBeDefined();
    await act(() => Promise.resolve(hidden?.({} as never)));
    expect(onActiveChange).toHaveBeenLastCalledWith(false);
    listen.mockRestore();
  });

  it("asks again from the keyboard's search key after a failure", async () => {
    let calls = 0;
    const { box } = await draw(() => {
      calls += 1;
      return Promise.resolve(
        calls === 1
          ? { data: null, error: { code: 'unknown', params: {}, hint: null } }
          : found([spot]),
      );
    });
    await type(box, 'zeb');
    await pause();
    await fireEvent(box(), 'submitEditing');
    await pause();
    expect(calls).toBe(2);
    expect(screen.getByRole('button', { name: 'Zeb Quarry Bridge, Zeb Hills' })).toBeOnTheScreen();
  });

  it('says what it found to VoiceOver, which has no live region', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const say = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
    const { box } = await draw(() => Promise.resolve(found([spot, town])));
    await type(box, 'zeb');
    await pause();
    expect(say).toHaveBeenLastCalledWith('2 places found', { queue: true });
    say.mockRestore();
  });

  it('says it is searching, then that nothing was found', async () => {
    const { box } = await draw(() => Promise.resolve(found([])));
    await type(box, 'qqqq');
    expect(screen.getByText('Searching…')).toBeOnTheScreen();
    await pause();
    expect(screen.getByText('No place found. You can still move the map.')).toBeOnTheScreen();
  });

  it('never shows the answer to words that have changed since', async () => {
    const answers: ((result: RpcResult<readonly PlaceHit[]>) => void)[] = [];
    const signals: AbortSignal[] = [];
    const { box } = await draw((_query, signal) => {
      signals.push(signal);
      return new Promise((resolve) => answers.push(resolve));
    });
    await type(box, 'zeb');
    await pause();
    await type(box, 'zeb hills');
    await pause();
    expect(signals[0]?.aborted).toBe(true);
    await act(() => Promise.resolve(answers[1]?.(found([town]))));
    await act(() => Promise.resolve(answers[0]?.(found([spot]))));
    expect(screen.getByRole('button', { name: 'Zeb Quarry, Area, Metn' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Zeb Quarry Bridge, Zeb Hills' })).toBeNull();
  });

  it('shows the error in words', async () => {
    const { box } = await draw(() =>
      Promise.resolve({ data: null, error: { code: 'rate_limited', params: {}, hint: null } }),
    );
    await type(box, 'zeb');
    await pause();
    expect(screen.getByText(/too many/iu)).toBeOnTheScreen();
  });
});

describe('the credit for the place names (ODbL)', () => {
  const CREDIT = 'Place names © OpenStreetMap contributors, Overture Maps Foundation';

  it('shows under the places found, and not before', async () => {
    const { box } = await draw(() => Promise.resolve(found([town])));
    expect(screen.queryByText(CREDIT)).toBeNull();
    await type(box, 'zeb');
    await pause();
    expect(screen.getByText(CREDIT)).toBeOnTheScreen();
  });
});
