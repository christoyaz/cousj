/** A calendar date, not an instant: read and written as UTC, so no time zone moves it. */
export const day = (date: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

export const month = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );

export const lbp = (amount: number) => `${new Intl.NumberFormat('en-US').format(amount)} L.L.`;

/** US cents as dollars. */
export const usd = (minor: number) => `US$${(minor / 100).toFixed(2)}`;
