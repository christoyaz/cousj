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

/** The card as the page has it, or null when there is no ride to show any more. */
function cardNow(card: OfflineCard, page: Page, now: Date): OfflineCard | null {
  if (page === 'gone' || page.relation === 'requester' || OVER.includes(page.status)) return null;
  const read = {
    departsAt: page.departureAt,
    latestArrivalAt: page.latestArrivalAt,
    savedAt: now.toISOString(),
  };
  if (card.side === 'riding' && page.relation === 'passenger') {
    const { status, pickupLabel, plannedEtaAt, promisedAt } = page.myBooking;
    if (status !== 'confirmed' && status !== 'boarded') return null;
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
    // Riders the server hides (a block, a sanction) still hold their seats: the ride is on.
    const booked = page.seats.some((s) => s.status === 'confirmed' || s.status === 'boarded');
    return booked ? { ...card, ...read, passengers: passengersOf(page) } : null;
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
        pageApplied(tripId);
        const next = held.flatMap((card) => {
          if (card.tripId !== tripId) return [card];
          const changed = cardNow(card, page, now);
          return changed === null ? [] : [changed];
        });
        return Promise.resolve(JSON.stringify(next) === JSON.stringify(held) ? null : next);
      },
      ports.store,
    );
  } catch {
    // The next read of My trips does it.
  }
}
