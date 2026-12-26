// The saved card to show: the earliest ride that is not over, and none once all are. Read when `wanted` turns
// true, then picked again each minute. Undefined while reading, null with none.
import { useEffect, useState } from 'react';
import type { OfflineCard } from './card';
import { readOfflineCards } from './card-store';
import { currentOwner } from './owner';

const HOUR_MS = 3600 * 1000;

/** A ride is over an hour after it was to arrive; from campus, where no arrival is promised, two after it left. */
function over(card: OfflineCard): number {
  return card.latestArrivalAt === null
    ? Date.parse(card.departsAt) + 2 * HOUR_MS
    : Date.parse(card.latestArrivalAt) + HOUR_MS;
}

export function nextCard(cards: readonly OfflineCard[], now: Date): OfflineCard | null {
  const sorted = [...cards].sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt));
  return sorted.find((card) => over(card) > now.getTime()) ?? null;
}

const TICK_MS = 60_000;

export function useNextCard(wanted: boolean): OfflineCard | null | undefined {
  const [cards, setCards] = useState<readonly OfflineCard[]>();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    void (async () => {
      const owner = await currentOwner();
      const read = owner === null ? [] : await readOfflineCards(owner, new Date());
      if (!live) return;
      setNow(new Date());
      setCards(read);
    })();
    // A ride ends while the phone stays offline: the next one takes its place.
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [wanted]);
  return cards === undefined ? undefined : nextCard(cards, now);
}
