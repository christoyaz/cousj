// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { collect, collected } from './pseudo-harvest';

describe('pseudo check: what a console page showed', () => {
  it('reads texts and accessible names, and marks one-line styles', () => {
    const page = document.createElement('div');
    page.innerHTML =
      '<p class="truncate"><b>Leaving soon</b></p><input placeholder="Search" aria-label="Find">';
    collect(page);
    expect(collected()).toEqual([
      { text: 'Leaving soon', clip: true },
      { text: 'Find' },
      { text: 'Search' },
    ]);
  });
});
