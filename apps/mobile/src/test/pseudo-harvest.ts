// Only `pnpm pseudo:check` loads this (jest --setupFilesAfterEnv): after each test it writes down the texts
// and accessible names the screen shows, and whether a line limit holds them (tools/pseudo/analyze.ts).
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface Node {
  props: Record<string, unknown>;
  children: (Node | string)[] | null;
}

const NAMES = ['accessibilityLabel', 'accessibilityHint', 'aria-label', 'placeholder', 'title'];

export function renderedTexts(tree: Node | string | (Node | string)[] | null) {
  const texts: { text: string; clip?: boolean }[] = [];
  const visit = (nodes: (Node | string)[], clip: boolean): void => {
    // Strings side by side are one line on screen: `{name} · {time}`.
    const line = nodes.filter((node) => typeof node === 'string').join('');
    if (line !== '') texts.push(clip ? { text: line, clip } : { text: line });
    for (const node of nodes) {
      if (typeof node === 'string') continue;
      for (const name of NAMES) {
        const value = node.props[name];
        if (typeof value === 'string') texts.push({ text: value });
      }
      visit(node.children ?? [], clip || typeof node.props['numberOfLines'] === 'number');
    }
  };
  visit(tree === null ? [] : [tree].flat(), false);
  return texts;
}

const out = process.env['PSEUDO_HARVEST'] as string | undefined;
if (out !== undefined) {
  // Registered before the cleanup a test's own import of the library adds: the screen is still there.
  afterEach(() => {
    let tree: Node | null;
    try {
      // `pure` adds no hooks of its own, so a test that renders nothing runs as it does without this file.
      const { screen } = jest.requireActual<typeof import('@testing-library/react-native')>(
        '@testing-library/react-native/pure',
      );
      tree = screen.toJSON();
    } catch {
      // Nothing was rendered, or the test unmounted it.
      return;
    }
    const texts = renderedTexts(tree);
    if (texts.length === 0) return;
    const file = expect.getState().testPath ?? 'unknown';
    writeFileSync(join(out, `${randomUUID()}.json`), JSON.stringify({ file, texts }));
  });
}
