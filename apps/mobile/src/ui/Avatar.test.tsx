// Avatar (07 §5.13, 05 §4.6): Paper's Avatar.Text with the initials of a full name on primaryContainer,
// 32 / 40 / 64 dp; it sits beside the name, so the screen reader skips it.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, isHiddenFromAccessibility, screen } from '@testing-library/react-native';
import { Dimensions, Platform, StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { renderWithI18n } from '../test/render';
import { Avatar, AvatarPhotoContext, initials, photoOf, type AvatarPhoto } from './Avatar';

const { sys } = tokens.color;

describe('Avatar (07 §5.13)', () => {
  it.each([
    ['Karim Haddad', 'KH'],
    ['Léa Azar', 'LA'],
    ['Maya Khoury', 'MK'],
    ['  jad   tannous ', 'JT'],
    ['Marie-Joëlle Abou Jaoudé', 'MJ'],
    ['Élie Saad', 'ÉS'],
    ['Yara', 'Y'],
    ['', ''],
  ])('takes the initials of %p: %p', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });

  it.each([
    ['sm', tokens.size.avatarSm],
    ['md', tokens.size.avatarMd],
    ['lg', tokens.size.avatarLg],
  ] as const)('draws size %s at %d dp, navy tint with navy initials', async (size, dp) => {
    await renderWithI18n(<Avatar name="Maya Khoury" size={size} testID="avatar" />);
    expect(screen.getByTestId('avatar', { includeHiddenElements: true })).toHaveStyle({
      width: dp,
      height: dp,
      backgroundColor: sys.primaryContainer,
    });
    expect(screen.getByText('MK', { includeHiddenElements: true })).toHaveStyle({
      color: sys.onPrimaryContainer,
    });
  });

  it('draws the initials in the medium family on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<Avatar name="Maya Khoury" testID="avatar" />);
    expect(screen.getByText('MK', { includeHiddenElements: true })).toHaveStyle({
      fontFamily: 'sans-serif-medium',
      fontWeight: 'normal',
    });
    jest.restoreAllMocks();
  });

  it("leaves the initials at Paper's regular weight on iOS", async () => {
    await renderWithI18n(<Avatar name="Maya Khoury" testID="avatar" />);
    expect(screen.getByText('MK', { includeHiddenElements: true })).toHaveStyle({
      fontWeight: '400',
    });
  });

  it('is 40 dp by default and hidden from the screen reader', async () => {
    await renderWithI18n(<Avatar name="Maya Khoury" testID="avatar" />);
    const avatar = screen.getByTestId('avatar', { includeHiddenElements: true });
    expect(avatar).toHaveStyle({ width: tokens.size.avatarMd });
    expect(isHiddenFromAccessibility(avatar)).toBe(true);
    expect(screen.queryByText('MK')).toBeNull();
  });

  // B05b large text (Tue 1 Dec 2026): on the device at Android 200 % the initials were cut to "K…" on every
  // trip card. The circle keeps its size (32 / 40 / 64 dp, 07 §5.13) and the full name beside it grows with
  // the text, so the decorative initials keep their 100 % size: a cap of 1 and the circle's own line height.
  describe('at 200 % text', () => {
    afterEach(() => jest.restoreAllMocks());

    it.each([
      ['sm', tokens.size.avatarSm, tokens.font.role.caption.android.fontSize],
      ['md', tokens.size.avatarMd, tokens.font.role.secondary.android.fontSize],
      ['lg', tokens.size.avatarLg, tokens.font.role.screenTitle.android.fontSize],
    ] as const)(
      'size %s: the initials keep their size on the line of the %d dp circle',
      async (size, dp, fontSize) => {
        jest
          .spyOn(Dimensions, 'get')
          .mockReturnValue({ width: 320, height: 640, scale: 2, fontScale: 2 });
        await renderWithI18n(<Avatar name="Karim Haddad" size={size} />);
        const label = screen.getByText('KH', { includeHiddenElements: true });
        expect(label.props.maxFontSizeMultiplier).toBe(1);
        const style = StyleSheet.flatten(label.props.style as StyleProp<TextStyle>);
        expect(style.fontSize).toBe(fontSize);
        expect(style.lineHeight).toBe(dp);
      },
    );
  });
});

describe('Avatar with a photo (X1; 05 M45)', () => {
  const uri = 'https://api.example.test/storage/v1/photo';

  it('draws the photo in the same circle, skipped by the screen reader', async () => {
    await renderWithI18n(<Avatar name="Maya Khoury" size="lg" uri={uri} />);
    const photo = screen.getByTestId('avatar-photo', { includeHiddenElements: true });
    expect(isHiddenFromAccessibility(photo)).toBe(true);
    expect(screen.queryByText('MK', { includeHiddenElements: true })).toBeNull();
  });

  it('falls back to the initials when the picture cannot be read', async () => {
    await renderWithI18n(<Avatar name="Maya Khoury" uri={uri} />);
    await fireEvent(screen.getByTestId('avatar-photo', { includeHiddenElements: true }), 'error');
    expect(screen.getByText('MK', { includeHiddenElements: true })).toBeOnTheScreen();
  });
});

describe('Avatar of another member (X1; review-log X1-11)', () => {
  const useLink = (owner: AvatarPhoto | null) =>
    owner === null ? null : 'https://api.example.test/storage/v1/their-photo';
  const draw = (photo: AvatarPhoto | null) =>
    renderWithI18n(
      <AvatarPhotoContext.Provider value={useLink}>
        <Avatar name="Maya Khoury" photo={photo} />
      </AvatarPhotoContext.Provider>,
    );

  it('draws the photo its owner’s link gives', async () => {
    await draw({ memberId: 'a' });
    expect(screen.getByTestId('avatar-photo', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('asks for nothing and draws initials for a member with no photo', async () => {
    await draw(photoOf({ id: 'a' }));
    expect(screen.getByText('MK', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('names a member only when the read says there is a photo', () => {
    expect(photoOf({ id: 'a', hasPhoto: true })).toEqual({ memberId: 'a' });
    expect(photoOf({ id: 'a', hasPhoto: false })).toBeNull();
    expect(photoOf(null)).toBeNull();
  });
});
