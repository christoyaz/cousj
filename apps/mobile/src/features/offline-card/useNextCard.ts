// The saved card to show: the earliest trip that has not left more than 3 h ago, else the latest one. Read when
// `wanted` turns true. Undefined while reading, null with none.
import { useEffect, useState } from 'react';
import type { OfflineCard } from './card';
import { readOfflineCards } from './card-store';
import { currentOwner } from './owner';

const ON_THE_ROAD_MS = 3 * 3600 * 1000;

export function nextCard(cards: readonly OfflineCard[], now: Date): OfflineCard | null {
  const sorted = [...cards].sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt));
  const next = sorted.find((card) => Date.parse(card.departsAt) + ON_THE_ROAD_MS > now.getTime());
  return next ?? sorted.at(-1) ?? null;
}

export function useNextCard(wanted: boolean): OfflineCard | null | undefined {
  const [card, setCard] = useState<OfflineCard | null | undefined>(undefined);
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    void (async () => {
      const owner = await currentOwner();
      const now = new Date();
      const found = owner === null ? null : nextCard(await readOfflineCards(owner, now), now);
      if (live) setCard(found);
    })();
    return () => {
      live = false;
    };
  }, [wanted]);
  return card;
}
