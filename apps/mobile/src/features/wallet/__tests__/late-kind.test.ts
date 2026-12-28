import { kindKey } from '../format';

// One late settlement is one line for each side: what was paid, and what was received (05 M51).
describe('a late arrival in the history', () => {
  it('reads as the fare paid to the passenger and as income to the driver, never as a refund', () => {
    expect(kindKey('late_arrival_refund', -115)).toBe('wallet.kind.latePaid');
    expect(kindKey('late_arrival_refund', 115)).toBe('wallet.kind.lateIncome');
  });
});
