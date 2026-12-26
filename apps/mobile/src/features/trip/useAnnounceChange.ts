// Whether a value that a screen reader announces as it changes is announced now (05 M36 A11y: changes of 2 min or
// more only): the first value, a value that goes away or comes back, and a change of at least `step` from the value
// last announced. Smaller changes add up until they reach it. The state is adjusted while rendering (React's way to
// derive state from a changed input), so the attribute is already `polite` in the render whose text changes.
import { useState } from 'react';

export function useAnnounceChange(value: number | null, step: number): boolean {
  // `baseline` is the value last announced; `current` is the value the announcement was made for.
  const [seen, setSeen] = useState<{ baseline: number | null; current: number | null }>({
    baseline: null,
    current: null,
  });
  const big = value === null || seen.baseline === null || Math.abs(value - seen.baseline) >= step;
  if (big && seen.baseline !== value) setSeen({ baseline: value, current: value });
  // a smaller change was not announced: a drift back to the value announced before it is not news either
  else if (!big && seen.current !== null && seen.current !== value) {
    setSeen({ baseline: seen.baseline, current: null });
  }
  return big || seen.current === value;
}
