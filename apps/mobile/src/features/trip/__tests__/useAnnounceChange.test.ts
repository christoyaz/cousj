// useAnnounceChange: a value a screen reader announces is announced when it first shows, when it goes or comes back,
// and when it moves by `step` or more from the one last announced; smaller drifts add up, and a drift back is not news.
import { renderHook } from '@testing-library/react-native';
import { useAnnounceChange } from '../useAnnounceChange';

const STEP = 2;

it('announces the first value, then only a change of the step from the last announced', async () => {
  const { result, rerender } = await renderHook(
    (value: number | null) => useAnnounceChange(value, STEP),
    {
      initialProps: 10,
    },
  );
  expect(result.current).toBe(true);
  await rerender(11);
  expect(result.current).toBe(false);
  await rerender(12);
  expect(result.current).toBe(true);
  await rerender(13);
  expect(result.current).toBe(false);
});

it('does not announce a drift back to the value announced before it', async () => {
  const { result, rerender } = await renderHook(
    (value: number | null) => useAnnounceChange(value, STEP),
    {
      initialProps: 10,
    },
  );
  await rerender(11);
  expect(result.current).toBe(false);
  await rerender(10);
  expect(result.current).toBe(false);
});

it('announces a value that goes away and one that comes back', async () => {
  const { result, rerender } = await renderHook(
    (value: number | null) => useAnnounceChange(value, STEP),
    {
      initialProps: 10,
    },
  );
  await rerender(null);
  expect(result.current).toBe(true);
  await rerender(10);
  expect(result.current).toBe(true);
});
