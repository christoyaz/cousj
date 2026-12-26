import { emergencyEntry } from '../window';

const at = (time: string) => new Date(`2026-12-25T${time}:00Z`);
const trip = { status: 'scheduled' as const, departureAt: '2026-12-25T07:00:00Z' };

describe('emergencyEntry (05 M26, M36: from T-60 to the wrap-up)', () => {
  it('is hidden before T-60, and there for the trip from it', () => {
    expect(emergencyEntry(trip, at('05:59'))).toBe('hidden');
    expect(emergencyEntry(trip, at('06:00'))).toBe('trip');
    expect(emergencyEntry({ ...trip, status: 'in_progress' }, at('05:00'))).toBe('trip');
  });

  it('keeps the calls with no Share once arrived, or for a seat the card refuses', () => {
    expect(emergencyEntry({ ...trip, status: 'arrived' }, at('08:00'))).toBe('plain');
    expect(emergencyEntry(trip, at('06:30'), 'no_show')).toBe('plain');
    expect(emergencyEntry(trip, at('06:30'), 'boarded')).toBe('trip');
  });

  it('is gone once the trip is over', () => {
    for (const status of ['completed', 'cancelled', 'lapsed'] as const) {
      expect(emergencyEntry({ ...trip, status }, at('08:00'))).toBe('hidden');
    }
  });
});
