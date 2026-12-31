import source from '../../../../packages/design-tokens/tokens.json';
import { ANDROID_MEDIUM_FAMILY, platformFace } from './android-medium';

it("names the tokens' medium family", () => {
  expect(ANDROID_MEDIUM_FAMILY).toBe(
    source.font.family.android.$extensions.cousj.reactNativeMedium,
  );
});

it('leaves iOS and the other weights as they are', () => {
  expect(platformFace({ fontWeight: '500' }, 'ios')).toEqual({ fontWeight: '500' });
  expect(platformFace({ fontWeight: '400' }, 'android')).toEqual({ fontWeight: '400' });
});
