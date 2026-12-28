// The wallet's words (05 M51): signed test amounts, the name of each kind of movement, and the Beirut week
// a movement belongs to (S0-132: entries by week).
import { tk } from '@cousj/i18n';
import { formatTime, formatWeekday } from '../../lib/time';
import { usd } from '../cost-share';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY = 86_400_000;

export const signedUsd = (minor: number) => `${minor < 0 ? '−' : '+'}$${usd(Math.abs(minor))}`;

const KINDS: Record<string, string> = {
  topup_credit: tk('wallet.kind.topup'),
  late_cancel_split: tk('wallet.kind.lateCancel'),
  no_show_capture: tk('wallet.kind.noShow'),
  admin_adjust: tk('wallet.kind.adjustment'),
  reversal: tk('wallet.kind.reversal'),
};

export function kindKey(kind: string, amountMinor: number): string {
  if (kind === 'release') {
    return amountMinor < 0 ? tk('wallet.kind.ridePaid') : tk('wallet.kind.rideIncome');
  }
  // The refund itself is money that never left the passenger: each side's line is what moved.
  if (kind === 'late_arrival_refund') {
    return amountMinor < 0 ? tk('wallet.kind.latePaid') : tk('wallet.kind.lateIncome');
  }
  return KINDS[kind] ?? tk('wallet.kind.other');
}

/** The Monday of the Beirut week of an instant, at Beirut noon, so that no clock change moves its date. */
export function weekOf(at: Date): Date {
  const noon = at.getTime() + (12 - Number(formatTime(at).slice(0, 2))) * 3_600_000;
  const days = WEEKDAYS.indexOf(formatWeekday(at, 'short'));
  return new Date(noon - days * DAY);
}
