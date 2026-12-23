// Only `pnpm pseudo:check` loads this (vitest.pseudo.config.ts): it writes down every text and accessible
// name a test's page showed, also in a state it left, and whether a one-line style holds it.
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';

const NAMES = ['aria-label', 'placeholder', 'title', 'alt'];
const ONE_LINE = '.truncate, .whitespace-nowrap, .text-ellipsis, [class*="line-clamp-"]';
const seen = new Map<string, { text: string; clip?: boolean }>();

export function collect(node: Node): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    const clip = node.parentElement?.closest(ONE_LINE) != null;
    if (text !== '') seen.set(`${String(clip)}${text}`, clip ? { text, clip } : { text });
    return;
  }
  if (node instanceof Element) {
    for (const name of NAMES) {
      const text = node.getAttribute(name);
      if (text) seen.set(`false${text}`, { text });
    }
  }
  node.childNodes.forEach(collect);
}

export const collected = (): { text: string; clip?: boolean }[] => [...seen.values()];

const out = process.env['PSEUDO_HARVEST'];
if (out !== undefined && typeof document !== 'undefined') {
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(collect);
      else collect(record.target);
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: NAMES,
  });
  afterAll(() => {
    const file = expect.getState().testPath ?? 'unknown';
    writeFileSync(join(out, `${randomUUID()}.json`), JSON.stringify({ file, texts: collected() }));
    seen.clear();
  });
}
