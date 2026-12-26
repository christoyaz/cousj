// 04 §8.2's rounding: km a whole number; CO₂ in kg with one decimal, in tonnes above 1,000 kg; money in whole
// US$. Grouped by hand, so the text does not depend on the phone's locale data (the app is in English).

function grouped(value: string): string {
  const [whole = '', decimals] = value.split('.');
  const spaced = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, ',');
  return decimals === undefined ? spaced : `${spaced}.${decimals}`;
}

export const kmAmount = (metres: number) => grouped(String(Math.round(metres / 1000)));

export function co2Amount(grams: number): { value: string; unit: 'kg' | 't' } {
  return grams > 1_000_000
    ? { value: grouped((grams / 1_000_000).toFixed(1)), unit: 't' }
    : { value: grouped((grams / 1000).toFixed(1)), unit: 'kg' };
}

export const litresAmount = (millilitres: number) => grouped((millilitres / 1000).toFixed(1));

/** From minor units (cents). */
export const usdAmount = (minor: number) => grouped(String(Math.round(minor / 100)));
