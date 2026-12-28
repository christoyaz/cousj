// AppText: every text of our screens and components asks for a role of font.role (07 §3.3, §14), never a
// size. Paper's own components read theme.fonts instead (theme.test.ts).
import { tokens } from '@cousj/design-tokens';
import { screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { renderWithI18n } from '../test/render';
import { AppText, textStyle, type TextRole } from './AppText';
import { androidFace } from '../test/android-face';

const WORDS = 'Pickup';
const ROLES = Object.keys(tokens.font.role) as TextRole[];
const MEDIUM = {
  fontFamily: 'sans-serif-medium',
  fontWeight: 'normal',
} as const;
const HEADERS: TextRole[] = ['screenTitle', 'screenTitleLarge', 'sectionTitle'];

describe('textStyle: the style of each role per platform (07 §3.3)', () => {
  it('knows the 13 roles of tokens v1.11', () => {
    expect(ROLES).toHaveLength(13);
  });

  it.each(ROLES)('%s takes its tokens on both platforms, the iOS ramp being a prop', (role) => {
    const { dynamicTypeRamp } = tokens.font.role[role].ios;
    expect({ ...textStyle(role, 'ios'), dynamicTypeRamp }).toEqual(tokens.font.role[role].ios);
    expect(textStyle(role, 'ios')).not.toHaveProperty('dynamicTypeRamp');
    // Android draws weight 500 as its medium family (07 §3.3); a bare '500' comes out regular on the phone.
    const android = tokens.font.role[role].android;
    expect(textStyle(role, 'android')).toEqual(
      android.fontWeight === '500' ? { ...android, ...MEDIUM } : android,
    );
  });

  it('sets no letter spacing on iOS, where SF Pro tracks itself (§3.3)', () => {
    expect(ROLES.filter((role) => 'letterSpacing' in textStyle(role, 'ios'))).toEqual([]);
  });

  it('gives tripTime tabular figures on both platforms', () => {
    expect(textStyle('tripTime', 'ios').fontVariant).toEqual(['tabular-nums']);
    expect(textStyle('tripTime', 'android').fontVariant).toEqual(['tabular-nums']);
  });
});

describe('AppText (07 §3.3; iOS under jest-expo)', () => {
  it("draws the role's iOS style with its dynamicTypeRamp", async () => {
    await renderWithI18n(<AppText role="cardTitle">{WORDS}</AppText>);
    const text = screen.getByText(WORDS);
    expect(text).toHaveStyle({ fontSize: 17, lineHeight: 22, fontWeight: '600' });
    expect(text.props).toMatchObject({ dynamicTypeRamp: 'headline' });
  });

  it.each(ROLES)('gives %s the iOS ramp of its style', async (role) => {
    await renderWithI18n(<AppText role={role}>{WORDS}</AppText>);
    expect(screen.getByText(WORDS).props).toMatchObject({
      dynamicTypeRamp: tokens.font.role[role].ios.dynamicTypeRamp,
    });
  });

  it("is drawn in the theme's onSurface ink unless the caller sets a colour", async () => {
    await renderWithI18n(<AppText role="body">{WORDS}</AppText>);
    expect(screen.getByText(WORDS)).toHaveStyle({ color: tokens.color.sys.onSurface });
  });

  it.each(HEADERS)('marks %s as a header', async (role) => {
    await renderWithI18n(<AppText role={role}>{WORDS}</AppText>);
    expect(screen.getByRole('header', { name: WORDS })).toBeOnTheScreen();
  });

  it.each(ROLES.filter((role) => !HEADERS.includes(role)))(
    'does not mark %s as a header',
    async (role) => {
      await renderWithI18n(<AppText role={role}>{WORDS}</AppText>);
      expect(screen.queryByRole('header')).toBeNull();
    },
  );

  it('takes no font size from the caller: the role decides (§3.3, "nothing sets fontSize")', async () => {
    await renderWithI18n(
      <AppText
        role="body"
        // @ts-expect-error -- a style holds no font size, line height, weight, family or letter spacing
        style={{ fontSize: 40 }}
      >
        {WORDS}
      </AppText>,
    );
    expect(screen.getByText(WORDS)).toHaveStyle({ fontSize: 17 });
  });

  it('keeps OS font scaling on (§3.3)', async () => {
    await renderWithI18n(<AppText role="body">{WORDS}</AppText>);
    expect(screen.getByText(WORDS).props.allowFontScaling).not.toBe(false);
  });

  it('lets no caller turn OS font scaling off, even forced through a cast (§3.3; B05b part 5a)', async () => {
    const forced = { allowFontScaling: false } as object;
    await renderWithI18n(
      <AppText role="body" {...forced}>
        {WORDS}
      </AppText>,
    );
    expect(screen.getByText(WORDS).props.allowFontScaling).toBe(true);
  });

  it('takes no allowFontScaling prop: the typecheck refuses it (§3.3; B05b part 5a)', async () => {
    await renderWithI18n(
      <AppText
        role="body"
        // @ts-expect-error -- allowFontScaling is not a prop of AppText: OS font scaling is always on
        allowFontScaling={false}
      >
        {WORDS}
      </AppText>,
    );
    expect(screen.getByText(WORDS).props.allowFontScaling).toBe(true);
  });
});

describe('AppText on Android', () => {
  afterEach(() => jest.restoreAllMocks());

  it("draws the role's Android style and no iOS ramp", async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<AppText role="tripTime">{WORDS}</AppText>);
    const text = screen.getByText(WORDS);
    expect(text).toHaveStyle({
      fontSize: 22,
      lineHeight: 28,
      ...androidFace('500'),
      fontVariant: ['tabular-nums'],
    });
    expect(text.props.dynamicTypeRamp).toBeUndefined();
  });
});
