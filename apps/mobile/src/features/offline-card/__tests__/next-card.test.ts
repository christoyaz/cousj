// Which saved ride M70 shows (B96): the earliest one that is not over, and none once all are.
import type { OfflineCard } from '../card';
import { nextCard } from '../useNextCard';

jest.mock('../card-store', () => ({}));
jest.mock('../owner', () => ({}));

const card = (tripId: string, departsAt: string, latestArrivalAt: string | null = null) =>
  ({ tripId, departsAt, latestArrivalAt }) as OfflineCard;

const morning = card('morning', '2026-12-21T07:00:00Z', '2026-12-21T07:40:00Z');
const back = card('back', '2026-12-21T09:45:00Z');
const at = (time: string) => new Date(`2026-12-21T${time}Z`);

describe('nextCard', () => {
  it('keeps the ride on the road, a late one too', () => {
    expect(nextCard([back, morning], at('07:20:00'))?.tripId).toBe('morning');
    expect(nextCard([back, morning], at('08:30:00'))?.tripId).toBe('morning');
  });

  it('moves to the ride back once the morning one is over', () => {
    expect(nextCard([morning, back], at('09:40:00'))?.tripId).toBe('back');
  });

  it('has none once every ride is over', () => {
    expect(nextCard([morning, back], at('12:00:00'))).toBeNull();
    expect(nextCard([], at('07:00:00'))).toBeNull();
  });
});
