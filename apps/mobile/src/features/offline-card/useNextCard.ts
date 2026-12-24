// The saved card to show: the earliest ride that is not over, and none once all are. Read when `wanted` turns
// true. Undefined while reading, null with none.
import { useEffect, useState } from 'react';
import type { OfflineCard } from './card';
import { readSettledCards } from './card-store';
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

export function useNextCard(wanted: boolean): OfflineCard | null | undefined {
  const [card, setCard] = useState<OfflineCard | null | undefined>(undefined);
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    void (async () => {
      const owner = await currentOwner();
      const now = new Date();
      const found = owner === null ? null : nextCard(await readSettledCards(owner, now), now);
      if (live) setCard(found);
    })();
    return () => {
      live = false;
    };
  }, [wanted]);
  return card;
}
