import { looksLikePhoneNumber } from '../phone-tip';

// Made-up digits, joined at run time so that no line of the repository looks like a phone number
// (security/gitleaks.toml), as tools/checks/gitleaks-rules.test.ts writes them.
const j = (...parts: string[]): string => parts.join('');

describe('looksLikePhoneNumber (design 08 §9.3, BR-06.2)', () => {
  it.each([
    j('03 ', '000 000'),
    j('3', '000000'),
    j('70 ', '000 000'),
    j('71-', '000-000'),
    j('76.', '000.000'),
    j('78/', '000000'),
    j('call me on 79', '000000.'),
    j('81', '000000'),
    j('+961 70 ', '000 000'),
    j('009613', '000000'),
    j('961 3 ', '000 000'),
    j('my number:70', '000000'),
    j('٧٠ ', '٠٠٠ ٠٠٠'),
  ])('sees a mobile number in "%s"', (draft) => {
    expect(looksLikePhoneNumber(draft)).toBe(true);
  });

  it.each([
    '',
    'See you at 07:41 near the gate.',
    'Room 7012, floor 3',
    j('12 ', '000 000'),
    j('70', '00000'),
    j('70', '0000000'),
    j('order 170', '000000'),
    'On 23/12/2026 at 18:00',
  ])('sees none in "%s"', (draft) => {
    expect(looksLikePhoneNumber(draft)).toBe(false);
  });
});
