// The skills vendored into .claude/skills (BUILD-STEPS B04, S0-144; research 13): the upstream text, unedited, at
// a pinned commit, each with its MIT LICENSE. Each file is pinned by its git blob SHA-1 at that commit, so an
// edit, a missing file or an extra one fails here. Moving a skill to a newer commit is a reviewed PR that
// changes these hashes (the commit at least 7 days old, as for packages).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot, walk } from './lib/repo.ts';

const VENDORED: Record<string, { source: string; files: Record<string, string> }> = {
  'expo-animation': {
    // expo/skills, plugins/expo/skills/expo-animation (agents/openai.yaml left out: OpenAI agent metadata); the
    // skill folder has its own LICENSE (MIT, Copyright (c) 2026 Emil Kowalski).
    source: 'expo/skills@05754e71d02abe0d2d7a2fb5259ccac41f5ea59c (Wed 28 Oct 2026)',
    files: {
      LICENSE: '57b46f1fd11dc62351ea548104a88aa3f659c11b',
      'RECIPES.md': '92c64f12cd118df764499466eb0315b233a52c76',
      'SKILL.md': '015ebb22382b1b0d1621002773ab71af94f2d24b',
    },
  },
  'expo-router': {
    // expo/skills, plugins/expo/skills/expo-router (agents/openai.yaml left out: OpenAI agent metadata); the
    // skill folder has no LICENSE, so it is the repository's (the same file as plugins/expo/LICENSE).
    source: 'expo/skills@05754e71d02abe0d2d7a2fb5259ccac41f5ea59c (Wed 28 Oct 2026)',
    files: {
      LICENSE: '548fbcb6e0cc27e99b2cd341feb421a67eafdd2f',
      'SKILL.md': 'f7abac62220bf2c8508bf20d3421e640487d0aa3',
      'references/form-sheet.md': '1ed80fb6f4e0c01104768079156381865a9dddd8',
      'references/route-structure.md': 'b552729a4d9b845b482f69d002433e146c1b41ab',
      'references/search.md': '9ca13bd58396a4aa9c4eb8e5a5fc21de552e8f86',
      'references/tabs.md': 'f689f74c506c04bc28a01ba6106ed2d77810e564',
      'references/toolbar-and-headers.md': '9706b8d3f09abd5bae0d56b6179664e99b7bf940',
      'references/zoom-transitions.md': '27e00a888aa2ba998443ea9e3006b11321d14849',
    },
  },
  'react-native-testing': {
    // callstack/react-native-testing-library, skills/react-native-testing (the upstream copy, S0-144).
    source:
      'callstack/react-native-testing-library@0ecb9c9c0cef163e01abdeae1b4b7c82af40d0b1 (Mon 19 Oct 2026)',
    files: {
      LICENSE: '6d08633dfff30885e9cd73572d7c236838d97ec9',
      'SKILL.md': '71f7cc1be424f64fed9f6baaef303548d0bef195',
      'references/anti-patterns.md': '016bffa541d62a5270fbb4b8b9d0b0b95f8d62ab',
      'references/api-reference-v13.md': 'ccba7b4279569dc106b55756de17b3b960fc13e1',
      'references/api-reference-v14.md': 'f5a2d1838da326a5b40990b24525ad6d1a32d0d8',
    },
  },
};

/** The git blob SHA-1 of a file, as `git hash-object` computes it. */
function blob(path: string): string {
  const bytes = readFileSync(path);
  return createHash('sha1')
    .update(`blob ${String(bytes.length)}\0`)
    .update(bytes)
    .digest('hex');
}

describe('the vendored skills are the upstream text at their pinned commits (B04, S0-144)', () => {
  it.each(Object.entries(VENDORED))('%s', (skill, { files }) => {
    const dir = `.claude/skills/${skill}`;
    const found = Object.fromEntries(
      walk(dir).map((path) => [path.slice(dir.length + 1), blob(join(repoRoot, path))]),
    );
    expect(found).toEqual(files);
  });

  it('holds only the vendored skills', () => {
    const skills = new Set(walk('.claude/skills').map((path) => path.split('/')[2]));
    expect([...skills].sort()).toEqual(Object.keys(VENDORED).sort());
  });

  // PR #61 review: walk() skips links and ignored folders, so git's own index is checked too: every entry under
  // .claude/skills is a regular file (mode 100644, never a link) with its pinned hash, and nothing else.
  it('commits only the pinned files, as regular files', () => {
    const index = execFileSync('git', ['ls-files', '--stage', '-z', '--', '.claude/skills'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    const committed = index
      .split('\0')
      .filter((entry) => entry !== '')
      .map((entry) => {
        const [meta = '', path = ''] = entry.split('\t');
        const [mode, hash] = meta.split(' ');
        return `${String(mode)} ${String(hash)} ${path}`;
      })
      .sort();
    const pinned = Object.entries(VENDORED)
      .flatMap(([skill, { files }]) =>
        Object.entries(files).map(
          ([file, hash]) => `100644 ${hash} .claude/skills/${skill}/${file}`,
        ),
      )
      .sort();
    expect(committed).toEqual(pinned);
  });
});
