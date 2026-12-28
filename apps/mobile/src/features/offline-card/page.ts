// What a trip's page says, taken to its saved card at once (B96; 05 §9.3), without waiting for the next read of My
// trips: a ride that is off leaves the card, a hidden name goes. It never adds a card. Best effort: it never
// rejects, and nothing is logged.
import type { DriverTrip, PassengerTrip, RequesterTrip } from '@cousj/api-client';
import { getSupabase } from '../../lib/supabase';
import { driverNameOf, OVER, passengersOf, type OfflineCard } from './card';
import { updateOfflineCards, type CardStore } from './card-store';
import { pageApplied } from './save';

export interface PagePorts {
  /** The signed-in member's id, or null. */
  owner(): Promise<string | null>;
  store?: CardStore;
}

type Page = DriverTrip | PassengerTrip | RequesterTrip | 'gone';

const live = (status: string) => status === 'confirmed' || status === 'boarded';

/** True when the page says there is no ride to keep a card for. */
function isOff(page: Page): boolean {
  if (page === 'gone' || page.relation === 'requester' || OVER.includes(page.status)) return true;
  if (page.relation === 'passenger') return !live(page.myBooking.status);
  // Riders the server hides (a block, a sanction) still hold their seats: the ride is on.
  return !page.seats.some((seat) => live(seat.status));
}

/** The card as a page of a ride that is on has it. */
function cardNow(card: OfflineCard, page: DriverTrip | PassengerTrip, now: Date): OfflineCard {
  const read = {
    departsAt: page.departureAt,
    latestArrivalAt: page.latestArrivalAt,
    savedAt: now.toISOString(),
  };
  if (card.side === 'riding' && page.relation === 'passenger') {
    const { pickupLabel, plannedEtaAt, promisedAt } = page.myBooking;
    return {
      ...card,
      ...read,
      driverName: driverNameOf(page),
      pickupLabel,
      pickupAt: plannedEtaAt,
      promisedAt,
    };
  }
  if (card.side === 'driving' && page.relation === 'driver') {
    return { ...card, ...read, passengers: passengersOf(page) };
  }
  return card;
}

const productionPorts: PagePorts = {
  async owner() {
    const { data } = await getSupabase().auth.getSession();
    return data.session?.user.id ?? null;
  },
};

export async function applyTripPage(
  tripId: string,
  page: Page,
  now: Date,
  ports: PagePorts = productionPorts,
): Promise<void> {
  try {
    const owner = await ports.owner();
    if (owner === null) return;
    await updateOfflineCards(
      owner,
      now,
      (held) => {
        const off = isOff(page);
        pageApplied(tripId, off);
        const next = held.flatMap((card) => {
          if (card.tripId !== tripId) return [card];
          // `off` covers 'gone' and a requester's page; the tests of both are for the type.
          if (off || page === 'gone' || page.relation === 'requester') return [];
          return [cardNow(card, page, now)];
        });
        return Promise.resolve(JSON.stringify(next) === JSON.stringify(held) ? null : next);
      },
      ports.store,
    );
  } catch {
    // The next read of My trips does it.
  }
}
