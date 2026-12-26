// The e2e build flag (05 §19.2 day-02; B38): app.config.ts sets `extra.e2eBuild` for the e2e profile and for the
// Android e2e run's own development build (android-e2e.yml sets COUSJ_E2E_BUILD there), and for no other build.
// A staging or production build is never an e2e build, whatever COUSJ_E2E_BUILD says: its Navigate link is always
// handed to the phone (lib/open-link.ts).
// expo-modules-core types every process.env value as `any`: read them as unknown.
const read = (name: string): string | undefined => {
  const value: unknown = process.env[name];
  return typeof value === 'string' ? value : undefined;
};
const saved = { appEnv: read('APP_ENV'), flag: read('COUSJ_E2E_BUILD') };
afterEach(() => {
  if (saved.appEnv === undefined) delete process.env.APP_ENV;
  else process.env.APP_ENV = saved.appEnv;
  if (saved.flag === undefined) delete process.env.COUSJ_E2E_BUILD;
  else process.env.COUSJ_E2E_BUILD = saved.flag;
});

function e2eBuild(appEnv: string, flag: string | undefined): unknown {
  process.env.APP_ENV = appEnv;
  if (flag === undefined) delete process.env.COUSJ_E2E_BUILD;
  else process.env.COUSJ_E2E_BUILD = flag;
  let extra: Record<string, unknown> | undefined;
  jest.isolateModules(() => {
    const { default: config } =
      jest.requireActual<typeof import('../../app.config')>('../../app.config');
    extra = config({ config: {} } as never).extra;
  });
  return extra?.['e2eBuild'];
}

describe('extra.e2eBuild', () => {
  it.each([
    ['e2e', undefined, true],
    ['e2e', '1', true],
    ['development', '1', true],
    ['development', undefined, false],
    ['development', '0', false],
    ['staging', '1', false],
    ['staging', undefined, false],
    ['production', '1', false],
    ['production', undefined, false],
  ])('for APP_ENV=%s and COUSJ_E2E_BUILD=%s it is %s', (appEnv, flag, expected) => {
    expect(e2eBuild(appEnv, flag)).toBe(expected);
  });
});
