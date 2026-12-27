// The status badge (design 06 §8.2): one colour per state from the token variables of tokens.css, and the
// text always present, so a state is never told by colour alone (09 DoD X2). Logical classes only (09 §2.6).
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusBadge, type StatusTone } from './StatusBadge';

// The caller's translated label; a constant, since the console lint refuses a literal visible prop.
const LABEL = 'In review';

describe('StatusBadge (design 06 §8.2)', () => {
  afterEach(() => {
    cleanup();
  });

  it.each([
    ['neutral', ['bg-muted', 'text-muted-foreground']],
    ['info', ['bg-secondary', 'text-secondary-foreground']],
    ['success', ['bg-success-container', 'text-on-success-container']],
    ['warning', ['bg-warning-container', 'text-on-warning-container']],
    ['error', ['bg-error-container', 'text-on-error-container']],
  ] as const)('gives the %s tone its token classes and keeps the text', (tone, classes) => {
    render(<StatusBadge tone={tone} label={LABEL} />);
    const badge = screen.getByText(LABEL);
    for (const name of classes) expect(badge.classList.contains(name)).toBe(true);
    expect(badge.getAttribute('data-tone')).toBe(tone);
  });

  it('gives every tone its own colour classes', () => {
    const tones: StatusTone[] = ['neutral', 'info', 'success', 'warning', 'error'];
    const seen = tones.map((tone) => {
      render(<StatusBadge tone={tone} label={tone} />);
      return screen.getByText(tone).className;
    });
    expect(new Set(seen).size).toBe(tones.length);
  });

  it('draws an icon of its own for each tone, hidden from screen readers', () => {
    const tones: StatusTone[] = ['neutral', 'info', 'success', 'warning', 'error'];
    const icons = tones.map((tone) => {
      render(<StatusBadge tone={tone} label={tone} />);
      const icon = screen.getByText(tone).querySelector('svg');
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
      return icon?.innerHTML;
    });
    expect(new Set(icons).size).toBe(tones.length);
  });

  it('writes no colour of its own and no physical class (07 §10, R-2)', () => {
    render(<StatusBadge tone="warning" label={LABEL} />);
    const badge = screen.getByText(LABEL);
    expect(badge.getAttribute('style')).toBeNull();
    expect(badge.className).not.toMatch(/(?:^|\s)(?:pl|pr|ml|mr|left|right)-/);
    expect(badge.className).not.toMatch(/#[0-9a-f]{3,8}/i);
  });
});
