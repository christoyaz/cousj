import { describe, expect, it } from 'vitest';
import { releaseNotes } from './release-notes.ts';

const LOG = `# Changelog

## [Unreleased]

- not this

## [1.0.0-rc.1] - 2027-01-10

### Added

- the first line

## [0.9.0]

- old
`;

describe('releaseNotes (design 09 §5.8: the CHANGELOG section of the tag)', () => {
  it("returns the tag's section and nothing else", () => {
    expect(releaseNotes(LOG, 'v1.0.0-rc.1', '1.0.0-rc.1')).toBe('### Added\n\n- the first line');
  });

  it('points to CHANGELOG.md when the section is longer than a release body can be', () => {
    const long = `## [2.0.0]\n\n${'- a line of the log\n'.repeat(8000)}`;
    const body = releaseNotes(long, 'v2.0.0', '2.0.0');
    expect(body.length).toBeLessThan(1000);
    expect(body).toContain('CHANGELOG-v2.0.0.md');
  });

  it('refuses a tag that is not the version of package.json', () => {
    expect(() => releaseNotes(LOG, 'v1.0.0', '1.0.0-rc.1')).toThrow(/package\.json/);
  });

  it('refuses a version that has no section, or an empty one', () => {
    expect(() => releaseNotes(LOG, 'v2.0.0', '2.0.0')).toThrow(/no section/);
    expect(() => releaseNotes('## [2.0.0]\n\n## [1.0.0]\n- x\n', 'v2.0.0', '2.0.0')).toThrow(
      /empty/,
    );
  });
});
