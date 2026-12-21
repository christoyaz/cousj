// The Users pages' date texts (design 06 §8.2): the server already cut each date to a Beirut calendar day
// ("2026-12-17") or month ("2026-09"), so these only spell them out, with no clock and no zone. en-US names the
// months ("Sep"), and the parts are joined by hand to the console's order, day first.
const MONTH = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long' });
const SHORT = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' });

function at(year: string, month: string, day = '1'): Date {
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
}

/** "2026-12-17" as "17 Dec 2026"; a value that is not a day is returned as it came. */
export function formatDay(value: string): string {
  const [year, month, day] = value.split('-');
  if (year === undefined || month === undefined || day === undefined) return value;
  return `${String(Number(day))} ${SHORT.format(at(year, month, day))} ${year}`;
}

/** "2026-09" as "September 2026"; a value that is not a month is returned as it came. */
export function formatMonth(value: string): string {
  const [year, month] = value.split('-');
  if (year === undefined || month === undefined) return value;
  return `${MONTH.format(at(year, month))} ${year}`;
}
