/**
 * @jest-environment node
 */
// B49: the app's bundle keeps zod's English messages only (05 §16). Zod's messages are never shown to a member (every
// visible string is an i18n key), and Metro removes nothing unused by itself.
import path from 'node:path';

interface Context {
  originModulePath: string;
  resolveRequest: (context: Context, name: string, platform: string) => unknown;
}

const config = jest.requireActual<{
  resolver: { resolveRequest: (context: Context, name: string, platform: string) => unknown };
}>('../../metro.config');

const mobile = path.join(__dirname, '../..');
const fallback = jest.fn(() => 'as-metro-finds-it');
const resolve = (originModulePath: string, name: string) =>
  config.resolver.resolveRequest({ originModulePath, resolveRequest: fallback }, name, 'android');

const external = path.join('node_modules', 'zod', 'v4', 'classic', 'external.js');

describe('the Metro config', () => {
  it("gives zod's list of locales the English-only file", () => {
    expect(resolve(path.join(mobile, '../..', external), '../locales/index.js')).toEqual({
      type: 'sourceFile',
      filePath: path.join(mobile, 'zod-locales.js'),
    });
  });

  it('leaves every other request to Metro', () => {
    expect(resolve(path.join(mobile, 'src', 'x.ts'), '../locales/index.js')).toBe(
      'as-metro-finds-it',
    );
    expect(resolve(path.join(mobile, '../..', external), './schemas.js')).toBe('as-metro-finds-it');
  });
});
