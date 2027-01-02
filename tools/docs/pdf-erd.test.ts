import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { splitErd } from './pdf-erd.ts';

const diagrams = (text: string): string[] =>
  [...text.matchAll(/^```mermaid\n([\s\S]*?)^```$/gm)].map((found) => found[1] ?? '');

describe('docs:pdf ERD', () => {
  const source = read('docs/generated/erd.md');
  const whole = diagrams(source)[0] ?? '';
  const parts = diagrams(splitErd(source));
  const lines = (text: string, pattern: RegExp) =>
    text.split('\n').filter((line) => pattern.test(line));

  // One picture of every table is a few millimetres a table on paper.
  it('draws the model in parts that can be read on a page', () => {
    expect(parts.length).toBeGreaterThan(8);
    for (const part of parts) {
      expect(part.startsWith('erDiagram\n')).toBe(true);
      expect(lines(part, /^ {2}\w+ \{$/).length).toBeLessThanOrEqual(8);
    }
  });

  it('keeps every table once with its columns, and every foreign key once', () => {
    for (const pattern of [/^ {2}\w+ \{$/, /^ {4}/]) {
      expect(parts.flatMap((part) => lines(part, pattern)).sort()).toEqual(
        lines(whole, pattern).sort(),
      );
    }
  });

  it('names each key by its column and draws left to right, to keep the text large', () => {
    const drawn = parts.flatMap((part) => lines(part, / : "/));
    const names = (all: string[]) => all.map((line) => line.split(' : ')[0]).sort();
    expect(names(drawn)).toEqual(names(lines(whole, / : "/)));
    expect(drawn).toContain(
      '  private_audit_checkpoints ||--o{ private_audit_bridges : "checkpoint_id"',
    );
    for (const part of parts) expect(part).toContain('\n  direction LR\n');
  });

  it('keeps the text around the diagram and names each part by its tables', () => {
    const out = splitErd(source);
    expect(out).toContain('# Entity-relationship diagram\n');
    expect(out).toContain('## private_audit_bridges to ');
  });

  it('leaves a page with no diagram as it is', () => {
    expect(splitErd('# A\n\nText.\n')).toBe('# A\n\nText.\n');
  });
});
