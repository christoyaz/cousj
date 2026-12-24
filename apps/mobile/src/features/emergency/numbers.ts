// The compiled-in numbers (05 M50; research 09 §7.1, checked Sat 26 Sep 2026), so the screen works with no
// network. The server's urgence.numbers replaces them once read.
import type { EmergencyNumber } from '@cousj/schemas';

export const DEFAULT_NUMBERS: readonly EmergencyNumber[] = [
  { number: '112', label: 'Police' },
  { number: '140', label: 'Red Cross' },
  { number: '125', label: 'Civil Defence' },
];
