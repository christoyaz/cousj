// B49 (05 §16): a release build imports each Paper component from its own file (babel.config.js). An import the
// mappings do not know falls back to Paper's index, which bundles the whole library again, so every one the app
// makes must be in them.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..', '..');
const src = path.join(root, 'src');

const sources = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
  (file) => /\.tsx?$/.test(file) && !/\.test\.|__tests__/.test(file),
);

/** The names the app's code (not its types) imports from Paper's index. */
function imported(): string[] {
  const names = new Set<string>();
  for (const file of sources) {
    const code = readFileSync(path.join(src, file), 'utf8');
    for (const [, list] of code.matchAll(/import\s+\{([^}]*)\}\s+from\s+'react-native-paper';/g)) {
      for (const name of (list ?? '').split(',').map((part) => part.trim())) {
        if (name !== '' && !name.startsWith('type ')) names.add(name.split(' as ')[0] ?? name);
      }
    }
  }
  return [...names].sort();
}

describe('Paper in a release build', () => {
  // Types only, written without the `type` word.
  const types = ['MD3Theme'];
  const { mappings } = jest.requireActual<{
    mappings: Record<string, { path: string; name: string } | undefined>;
  }>('../../paper-mappings.js');

  it('knows the file of every name the app imports', () => {
    const names = imported().filter((name) => !types.includes(name));
    expect(names).toContain('MD3LightTheme');
    expect(names.filter((name) => mappings[name] === undefined)).toEqual([]);
  });

  it('points each of them at a file that is there', () => {
    const paper = path.dirname(require.resolve('react-native-paper/package.json'));
    const missing = imported()
      .filter((name) => !types.includes(name))
      .map((name) => mappings[name]?.path ?? name)
      .filter(
        (file) =>
          !existsSync(`${path.join(paper, file)}.js`) &&
          !existsSync(path.join(paper, file, 'index.js')),
      );
    expect(missing).toEqual([]);
  });

  it('is what babel.config.js gives the release build', () => {
    const config = jest.requireActual<(api: unknown) => unknown>('../../babel.config.js')({
      cache: { using: () => undefined },
    });
    expect(config).toMatchObject({
      presets: ['babel-preset-expo'],
      env: {
        production: {
          plugins: [
            ['react-native-paper/babel', { mappings: path.join(root, 'paper-mappings.js') }],
          ],
        },
      },
    });
  });
});
