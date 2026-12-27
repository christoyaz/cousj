// Amounts as the app writes them, grouped by hand so the text does not depend on the phone's locale data.
const grouped = (whole: string) => whole.replace(/\B(?=(\d{3})+(?!\d))/gu, ',');

/** US cents as dollars with two decimals. */
export function usd(minor: number): string {
  const [whole = '', cents = ''] = (minor / 100).toFixed(2).split('.');
  return `${grouped(whole)}.${cents}`;
}

export const lbp = (pounds: number) => grouped(String(pounds));
