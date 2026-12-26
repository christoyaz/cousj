// The notes of a release (design 09 §5.8): the CHANGELOG section of the tagged version. It fails when the tag is not
// the version of package.json, or the section is missing or empty, so release.yml stops before it builds anything.
// Usage: node tools/ci/release-notes.ts <tag>
import { read } from '../checks/lib/repo.ts';

/** GitHub refuses a release body over 125 000 characters; a longer section goes in the attached file only. */
const BODY_LIMIT = 100_000;

export function releaseNotes(changelog: string, tag: string, version: string): string {
  if (tag !== `v${version}`) {
    throw new Error(
      `release-notes: the tag ${tag} is not v${version}, the version of package.json`,
    );
  }
  const lines = changelog.split('\n');
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) throw new Error(`release-notes: CHANGELOG.md has no section ## [${version}]`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## '));
  const section = rest
    .slice(0, end === -1 ? undefined : end)
    .join('\n')
    .trim();
  if (section === '') throw new Error(`release-notes: the section ## [${version}] is empty`);
  if (section.length <= BODY_LIMIT) return section;
  return `The changes of ${version} are in the attached file CHANGELOG-${tag}.md, under ## [${version}].`;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const { version } = JSON.parse(read('package.json')) as { version: string };
  console.log(releaseNotes(read('CHANGELOG.md'), process.argv[2] ?? '', version));
}
