// The chat composer's safety tip (design 08 §9.3, BR-06.2; 05 P2): does a draft hold what looks like a Lebanese
// mobile number? The prefixes are 08 §22.3's (3, 70, 71, 76, 78, 79, 81), as security/gitleaks.toml reads them, with
// or without 0, 961, +961 or 00961 and with a space, dot, dash or slash between the groups. A tip only: nothing is
// blocked, sent anywhere or stored.
const MOBILE =
  /(?:^|\D)(?:(?:\+|00)?961[\s./-]?|0)?(?:3|7[01689]|81)[\s./-]?\d{3}[\s./-]?\d{3}(?!\d)/;

/** Arabic-Indic and Persian digits as ASCII ones, so a number typed on an Arabic keyboard is seen. */
const toAscii = (text: string): string =>
  text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 0xf));

export function looksLikePhoneNumber(draft: string): boolean {
  return MOBILE.test(toAscii(draft));
}
